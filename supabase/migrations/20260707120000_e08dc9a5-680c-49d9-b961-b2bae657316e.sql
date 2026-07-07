-- ============================================================================
-- Authoritative, self-healing match state.
--
-- Root-cause fix for the spurious `already_in_match` error.
--
-- `active_matches` (where ended_at IS NULL) is the SINGLE SOURCE OF TRUTH for
-- "this session is in a call". The old `join_queue` hard-rejected whenever such
-- a row existed, but nothing reliably closed those rows:
--   * mark_offline (tab close / refresh / crash) left the match OPEN,
--   * client cancel / failed-connect / error paths never called end_match,
-- so the very next search saw a stale open row and threw `already_in_match`.
--
-- The fix: starting a new search (or going offline) is an explicit intent that
-- SUPERSEDES any prior match this session still holds open. Instead of
-- rejecting, we release the caller's own open matches first (notifying the
-- peer). A session can therefore never get stuck "already in a match".
-- ============================================================================

-- Release every open match a session participates in. Ends the match row,
-- resets BOTH participants' status/current_match, and notifies the peer.
-- Idempotent and safe to call on every search / offline transition.
create or replace function public._release_open_matches(p_session_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.active_matches;
  v_peer uuid;
begin
  for v_match in
    select * from public.active_matches
    where (session_a = p_session_id or session_b = p_session_id)
      and ended_at is null
    for update
  loop
    update public.active_matches
      set ended_at = now(), status = 'ended'
      where id = v_match.id and ended_at is null;

    -- Only clear a participant if it still points at THIS match, so we never
    -- clobber a peer who has already advanced into a newer match.
    update public.guest_sessions
      set status = case when status = 'matched' then 'online' else status end,
          current_match = null,
          last_seen = now()
      where id in (v_match.session_a, v_match.session_b)
        and current_match = v_match.id;

    v_peer := case when v_match.session_a = p_session_id
                   then v_match.session_b else v_match.session_a end;

    perform realtime.send(
      jsonb_build_object('match_id', v_match.id),
      'ended',
      'matchmaking:' || v_peer::text,
      false
    );
  end loop;
end
$$;
revoke all on function public._release_open_matches(uuid) from public;
grant execute on function public._release_open_matches(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- join_queue: self-heal instead of rejecting on a stale open match.
-- ---------------------------------------------------------------------------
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

  -- A fresh search supersedes any prior match this session still holds open
  -- (after a crash, failed connect, refresh, or an un-acked cancel). Release
  -- it here so we never strand the caller with `already_in_match`.
  perform public._release_open_matches(p_session_id);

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

-- ---------------------------------------------------------------------------
-- mark_offline: release open matches so a tab close / refresh never leaves a
-- ghost match behind (which would block the peer AND the returning user).
-- ---------------------------------------------------------------------------
create or replace function public.mark_offline(p_session_id uuid, p_session_token uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._verify_session(p_session_id, p_session_token);
  delete from public.matchmaking_queue where session_id = p_session_id;
  perform public._release_open_matches(p_session_id);
  update public.guest_sessions
    set status = 'offline', last_seen = now()
    where id = p_session_id;
end
$$;
revoke all on function public.mark_offline(uuid, uuid) from public;
grant execute on function public.mark_offline(uuid, uuid) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- respond_join_request: on accept, include the peer's session id + metadata in
-- the pin_response broadcast so a requester who is NOT actively searching (e.g.
-- opened the PIN sheet from the header) can connect directly without going
-- through the matchmaking queue. Behaviour is otherwise unchanged.
-- ---------------------------------------------------------------------------
create or replace function public.respond_join_request(
  p_session_id uuid, p_session_token uuid, p_request_id uuid, p_accept boolean
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_req public.pin_join_requests;
  v_requester public.guest_sessions;
  v_target public.guest_sessions;
  v_match_id uuid;
begin
  perform public._verify_session(p_session_id, p_session_token);
  select * into v_req from public.pin_join_requests where id = p_request_id for update;
  if not found then raise exception 'request_not_found'; end if;
  if v_req.target_session <> p_session_id then raise exception 'not_target'; end if;
  if v_req.status <> 'pending' then raise exception 'not_pending'; end if;
  if v_req.expires_at < now() then
    update public.pin_join_requests set status = 'expired' where id = p_request_id;
    raise exception 'request_expired';
  end if;

  select * into v_requester from public.guest_sessions where id = v_req.requester_session;
  select * into v_target from public.guest_sessions where id = v_req.target_session;

  if not p_accept then
    update public.pin_join_requests set status = 'declined' where id = p_request_id;
    perform realtime.send(
      jsonb_build_object('request_id', p_request_id, 'status', 'declined'),
      'pin_response',
      'pin_requests:' || v_req.requester_session::text,
      false
    );
    return jsonb_build_object('status', 'declined');
  end if;

  -- Accept: release any stale open matches on either side first (self-heal),
  -- then require both to be free of a live call.
  perform public._release_open_matches(v_req.requester_session);
  perform public._release_open_matches(v_req.target_session);
  select * into v_requester from public.guest_sessions where id = v_req.requester_session;
  select * into v_target from public.guest_sessions where id = v_req.target_session;
  if v_target.current_match is not null or v_requester.current_match is not null then
    update public.pin_join_requests set status = 'cancelled' where id = p_request_id;
    raise exception 'no_longer_available';
  end if;

  -- Evict both from queue, create match
  delete from public.matchmaking_queue where session_id in (v_req.requester_session, v_req.target_session);

  insert into public.active_matches(session_a, session_b, status)
    values (v_req.requester_session, v_req.target_session, 'pending')
    returning id into v_match_id;

  update public.guest_sessions
    set status = 'matched', current_match = v_match_id, last_seen = now()
    where id in (v_req.requester_session, v_req.target_session);

  update public.pin_join_requests set status = 'accepted' where id = p_request_id;

  -- Cancel any other pending requests touching either party
  update public.pin_join_requests set status = 'cancelled'
    where status = 'pending' and id <> p_request_id
      and (requester_session in (v_req.requester_session, v_req.target_session)
        or target_session   in (v_req.requester_session, v_req.target_session));

  -- Requester is caller (they initiated). Broadcast to requester's matchmaking topic.
  perform realtime.send(
    jsonb_build_object(
      'match_id', v_match_id,
      'peer_session_id', v_req.target_session,
      'is_caller', true,
      'peer_country', v_target.country,
      'peer_age_range', v_target.age_range,
      'peer_interests', to_jsonb(v_target.interests)
    ),
    'matched',
    'matchmaking:' || v_req.requester_session::text,
    false
  );
  -- And to target's matchmaking topic.
  perform realtime.send(
    jsonb_build_object(
      'match_id', v_match_id,
      'peer_session_id', v_req.requester_session,
      'is_caller', false,
      'peer_country', v_requester.country,
      'peer_age_range', v_requester.age_range,
      'peer_interests', to_jsonb(v_requester.interests)
    ),
    'matched',
    'matchmaking:' || v_req.target_session::text,
    false
  );

  -- Confirm on the requester's pin channel WITH peer details so a requester
  -- that isn't running the matchmaking listener can connect directly.
  perform realtime.send(
    jsonb_build_object(
      'request_id', p_request_id,
      'status', 'accepted',
      'match_id', v_match_id,
      'peer_session_id', v_req.target_session,
      'is_caller', true,
      'peer_country', v_target.country,
      'peer_age_range', v_target.age_range,
      'peer_interests', to_jsonb(v_target.interests)
    ),
    'pin_response',
    'pin_requests:' || v_req.requester_session::text,
    false
  );

  return jsonb_build_object('status', 'accepted', 'match_id', v_match_id);
end $$;
