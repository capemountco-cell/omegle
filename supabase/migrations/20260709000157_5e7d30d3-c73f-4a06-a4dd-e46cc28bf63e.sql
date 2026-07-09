
create or replace function public.release_stale_matches(p_session_id uuid, p_session_token uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r record;
begin
  perform public._verify_session(p_session_id, p_session_token);

  for r in
    select id, session_a, session_b
      from public.active_matches
      where ended_at is null
        and (session_a = p_session_id or session_b = p_session_id)
  loop
    update public.active_matches
      set ended_at = now(), status = 'ended'
      where id = r.id and ended_at is null;

    update public.guest_sessions
      set status = 'online', current_match = null, last_seen = now()
      where id in (r.session_a, r.session_b);

    perform realtime.send(
      jsonb_build_object('match_id', r.id),
      'ended',
      'matchmaking:' || (case when r.session_a = p_session_id then r.session_b else r.session_a end)::text,
      false
    );
  end loop;

  delete from public.matchmaking_queue where session_id = p_session_id;

  update public.pin_join_requests
    set status = 'cancelled'
    where status = 'pending'
      and (requester_session = p_session_id or target_session = p_session_id);

  update public.guest_sessions
    set status = 'online', current_match = null, last_seen = now()
    where id = p_session_id;
end
$$;

grant execute on function public.release_stale_matches(uuid, uuid) to anon, authenticated;
