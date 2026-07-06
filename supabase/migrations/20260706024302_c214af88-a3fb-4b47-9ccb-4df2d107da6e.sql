
-- ============ ENUMS ============
create type public.chat_status as enum ('online','searching','matched','busy','offline');
create type public.match_status as enum ('pending','connected','ended','failed');

-- ============ TABLES ============
create table public.guest_sessions (
  id uuid primary key default gen_random_uuid(),
  anonymous_id uuid unique not null,
  session_token uuid not null default gen_random_uuid(),
  country text,
  language text,
  gender text,
  preferred_gender text,
  age_range text,
  interests text[] not null default '{}',
  status public.chat_status not null default 'online',
  current_match uuid,
  last_seen timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index guest_sessions_status_idx on public.guest_sessions(status);
create index guest_sessions_last_seen_idx on public.guest_sessions(last_seen);

create table public.matchmaking_queue (
  id uuid primary key default gen_random_uuid(),
  session_id uuid unique not null references public.guest_sessions(id) on delete cascade,
  joined_at timestamptz not null default now(),
  search_preferences jsonb not null default '{}'::jsonb,
  last_ping timestamptz not null default now()
);
create index matchmaking_queue_joined_at_idx on public.matchmaking_queue(joined_at);
create index matchmaking_queue_last_ping_idx on public.matchmaking_queue(last_ping);

create table public.active_matches (
  id uuid primary key default gen_random_uuid(),
  session_a uuid not null references public.guest_sessions(id) on delete cascade,
  session_b uuid not null references public.guest_sessions(id) on delete cascade,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  status public.match_status not null default 'pending',
  constraint active_matches_distinct check (session_a <> session_b)
);
create index active_matches_a_open_idx on public.active_matches(session_a) where ended_at is null;
create index active_matches_b_open_idx on public.active_matches(session_b) where ended_at is null;

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter uuid references public.guest_sessions(id) on delete set null,
  reported uuid references public.guest_sessions(id) on delete set null,
  session uuid references public.active_matches(id) on delete set null,
  reason text not null,
  notes text,
  grok_score numeric,
  created_at timestamptz not null default now()
);
create index reports_reported_idx on public.reports(reported);

create table public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.reports(id) on delete cascade,
  action text not null,
  confidence numeric,
  reviewed boolean not null default false,
  created_at timestamptz not null default now()
);

-- ============ GRANTS ============
-- No direct anon access — everything goes through SECURITY DEFINER RPCs.
grant all on public.guest_sessions      to service_role;
grant all on public.matchmaking_queue   to service_role;
grant all on public.active_matches      to service_role;
grant all on public.reports             to service_role;
grant all on public.moderation_actions  to service_role;

-- ============ RLS ============
alter table public.guest_sessions      enable row level security;
alter table public.matchmaking_queue   enable row level security;
alter table public.active_matches      enable row level security;
alter table public.reports             enable row level security;
alter table public.moderation_actions  enable row level security;
-- No policies for anon/authenticated. Default-deny. RPCs bypass RLS via SECURITY DEFINER.

-- ============ HELPERS ============
create or replace function public._verify_session(p_session_id uuid, p_token uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.guest_sessions
    where id = p_session_id and session_token = p_token
  ) then
    raise exception 'unauthorized' using errcode = '28000';
  end if;
end
$$;
revoke all on function public._verify_session(uuid, uuid) from public;
grant execute on function public._verify_session(uuid, uuid) to service_role;

-- ============ RPCs ============
-- register_guest: upsert a guest by anonymous_id, return session_id + session_token.
create or replace function public.register_guest(
  p_anonymous_id uuid,
  p_filters jsonb,
  p_age_confirmed boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.guest_sessions;
begin
  if p_anonymous_id is null then
    raise exception 'anonymous_id_required';
  end if;
  if not coalesce(p_age_confirmed, false) then
    raise exception 'age_not_confirmed';
  end if;

  insert into public.guest_sessions (
    anonymous_id, country, language, gender, preferred_gender, age_range, interests, status, last_seen
  ) values (
    p_anonymous_id,
    nullif(p_filters->>'country',''),
    nullif(p_filters->>'language',''),
    nullif(p_filters->>'gender',''),
    nullif(p_filters->>'preferred_gender',''),
    nullif(p_filters->>'age_range',''),
    coalesce(
      (select array_agg(value) from jsonb_array_elements_text(p_filters->'interests') as t(value)),
      '{}'::text[]
    ),
    'online',
    now()
  )
  on conflict (anonymous_id) do update set
    country          = excluded.country,
    language         = excluded.language,
    gender           = excluded.gender,
    preferred_gender = excluded.preferred_gender,
    age_range        = excluded.age_range,
    interests        = excluded.interests,
    last_seen        = now()
  returning * into v_row;

  return jsonb_build_object(
    'session_id', v_row.id,
    'session_token', v_row.session_token
  );
end
$$;
revoke all on function public.register_guest(uuid, jsonb, boolean) from public;
grant execute on function public.register_guest(uuid, jsonb, boolean) to anon, authenticated, service_role;

-- join_queue: try to match immediately, else enqueue. Notifies via realtime broadcast.
create or replace function public.join_queue(
  p_session_id uuid,
  p_session_token uuid,
  p_preferences jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_self public.guest_sessions;
  v_peer_session uuid;
  v_peer public.guest_sessions;
  v_match_id uuid;
begin
  perform public._verify_session(p_session_id, p_session_token);

  -- Reject if already in an open match
  if exists (
    select 1 from public.active_matches
    where (session_a = p_session_id or session_b = p_session_id) and ended_at is null
  ) then
    raise exception 'already_in_match';
  end if;

  -- Prune stale queue rows
  delete from public.matchmaking_queue where last_ping < now() - interval '30 seconds';

  select * into v_self from public.guest_sessions where id = p_session_id for update;
  if not found then raise exception 'session_not_found'; end if;

  -- Look for a compatible peer already waiting.
  select q.session_id into v_peer_session
    from public.matchmaking_queue q
    join public.guest_sessions s on s.id = q.session_id
    where q.session_id <> p_session_id
      and (
        coalesce(p_preferences->>'preferred_gender','everyone') = 'everyone'
        or s.gender is null
        or s.gender = p_preferences->>'preferred_gender'
      )
      and (
        coalesce(q.search_preferences->>'preferred_gender','everyone') = 'everyone'
        or v_self.gender is null
        or v_self.gender = q.search_preferences->>'preferred_gender'
      )
      and (
        coalesce(p_preferences->>'country','all') = 'all'
        or s.country is null
        or s.country = p_preferences->>'country'
      )
      and (
        coalesce(q.search_preferences->>'country','all') = 'all'
        or v_self.country is null
        or v_self.country = q.search_preferences->>'country'
      )
    order by q.joined_at asc
    limit 1
    for update skip locked;

  if v_peer_session is not null then
    delete from public.matchmaking_queue where session_id = v_peer_session;
    select * into v_peer from public.guest_sessions where id = v_peer_session;

    insert into public.active_matches (session_a, session_b, status)
    values (p_session_id, v_peer_session, 'pending')
    returning id into v_match_id;

    update public.guest_sessions
      set status = 'matched', current_match = v_match_id, last_seen = now()
      where id in (p_session_id, v_peer_session);

    -- Broadcast to the waiting peer only (this caller gets the sync return).
    perform realtime.send(
      jsonb_build_object(
        'match_id', v_match_id,
        'peer_session_id', p_session_id,
        'is_caller', false,
        'peer_country', v_self.country,
        'peer_age_range', v_self.age_range,
        'peer_interests', to_jsonb(v_self.interests)
      ),
      'matched',
      'matchmaking:' || v_peer_session::text,
      false
    );

    return jsonb_build_object(
      'matched', true,
      'match_id', v_match_id,
      'peer_session_id', v_peer_session,
      'is_caller', true,
      'peer_country', v_peer.country,
      'peer_age_range', v_peer.age_range,
      'peer_interests', to_jsonb(v_peer.interests)
    );
  end if;

  -- No peer yet — enqueue.
  insert into public.matchmaking_queue (session_id, search_preferences, last_ping, joined_at)
  values (p_session_id, p_preferences, now(), now())
  on conflict (session_id) do update
    set search_preferences = excluded.search_preferences,
        last_ping = now(),
        joined_at = now();

  update public.guest_sessions
    set status = 'searching', last_seen = now()
    where id = p_session_id;

  return jsonb_build_object('matched', false);
end
$$;
revoke all on function public.join_queue(uuid, uuid, jsonb) from public;
grant execute on function public.join_queue(uuid, uuid, jsonb) to anon, authenticated, service_role;

-- ping_queue: heartbeat to keep queue row fresh.
create or replace function public.ping_queue(p_session_id uuid, p_session_token uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._verify_session(p_session_id, p_session_token);
  update public.matchmaking_queue set last_ping = now() where session_id = p_session_id;
  update public.guest_sessions set last_seen = now() where id = p_session_id;
end
$$;
revoke all on function public.ping_queue(uuid, uuid) from public;
grant execute on function public.ping_queue(uuid, uuid) to anon, authenticated, service_role;

-- leave_queue: cancel search.
create or replace function public.leave_queue(p_session_id uuid, p_session_token uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._verify_session(p_session_id, p_session_token);
  delete from public.matchmaking_queue where session_id = p_session_id;
  update public.guest_sessions
    set status = case when status = 'searching' then 'online' else status end,
        last_seen = now()
    where id = p_session_id;
end
$$;
revoke all on function public.leave_queue(uuid, uuid) from public;
grant execute on function public.leave_queue(uuid, uuid) to anon, authenticated, service_role;

-- mark_connected: peer connection established.
create or replace function public.mark_connected(p_session_id uuid, p_session_token uuid, p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._verify_session(p_session_id, p_session_token);
  update public.active_matches
    set status = 'connected'
    where id = p_match_id and status = 'pending'
      and (session_a = p_session_id or session_b = p_session_id);
end
$$;
revoke all on function public.mark_connected(uuid, uuid, uuid) from public;
grant execute on function public.mark_connected(uuid, uuid, uuid) to anon, authenticated, service_role;

-- end_match: end current match, notify peer.
create or replace function public.end_match(p_session_id uuid, p_session_token uuid, p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.active_matches;
  v_peer uuid;
begin
  perform public._verify_session(p_session_id, p_session_token);
  select * into v_match from public.active_matches where id = p_match_id;
  if not found then return; end if;
  if v_match.session_a <> p_session_id and v_match.session_b <> p_session_id then
    raise exception 'not_a_participant';
  end if;

  update public.active_matches
    set ended_at = now(), status = 'ended'
    where id = p_match_id and ended_at is null;

  update public.guest_sessions
    set status = 'online', current_match = null, last_seen = now()
    where id in (v_match.session_a, v_match.session_b);

  v_peer := case when v_match.session_a = p_session_id then v_match.session_b else v_match.session_a end;

  perform realtime.send(
    jsonb_build_object('match_id', p_match_id),
    'ended',
    'matchmaking:' || v_peer::text,
    false
  );
end
$$;
revoke all on function public.end_match(uuid, uuid, uuid) from public;
grant execute on function public.end_match(uuid, uuid, uuid) to anon, authenticated, service_role;

-- report_user: file a safety report.
create or replace function public.report_user(
  p_session_id uuid,
  p_session_token uuid,
  p_reported_session uuid,
  p_match_id uuid,
  p_reason text,
  p_notes text
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare v_id uuid;
begin
  perform public._verify_session(p_session_id, p_session_token);
  if p_reason is null or length(p_reason) = 0 or length(p_reason) > 100 then
    raise exception 'invalid_reason';
  end if;
  if p_notes is not null and length(p_notes) > 1000 then
    raise exception 'notes_too_long';
  end if;
  insert into public.reports (reporter, reported, session, reason, notes)
  values (p_session_id, p_reported_session, p_match_id, p_reason, p_notes)
  returning id into v_id;
  return v_id;
end
$$;
revoke all on function public.report_user(uuid, uuid, uuid, uuid, text, text) from public;
grant execute on function public.report_user(uuid, uuid, uuid, uuid, text, text) to anon, authenticated, service_role;

-- mark_offline: called on unload / disconnect.
create or replace function public.mark_offline(p_session_id uuid, p_session_token uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._verify_session(p_session_id, p_session_token);
  delete from public.matchmaking_queue where session_id = p_session_id;
  update public.guest_sessions
    set status = 'offline', last_seen = now()
    where id = p_session_id;
end
$$;
revoke all on function public.mark_offline(uuid, uuid) from public;
grant execute on function public.mark_offline(uuid, uuid) to anon, authenticated, service_role;
