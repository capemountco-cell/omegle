
-- 1. Add pin to guest_sessions
ALTER TABLE public.guest_sessions ADD COLUMN IF NOT EXISTS pin text;
CREATE UNIQUE INDEX IF NOT EXISTS guest_sessions_pin_unique ON public.guest_sessions(pin) WHERE pin IS NOT NULL;

-- 2. Join requests table
CREATE TABLE IF NOT EXISTS public.pin_join_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_session uuid NOT NULL,
  target_session uuid NOT NULL,
  pin text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 seconds')
);
CREATE INDEX IF NOT EXISTS pin_join_requests_target_pending
  ON public.pin_join_requests(target_session) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS pin_join_requests_requester_pending
  ON public.pin_join_requests(requester_session) WHERE status = 'pending';

GRANT ALL ON public.pin_join_requests TO service_role;
ALTER TABLE public.pin_join_requests ENABLE ROW LEVEL SECURITY;
-- No policies: access is via security-definer RPCs only.

-- 3. Simple attempt-rate-limit table (for brute-force pin lookups)
CREATE TABLE IF NOT EXISTS public.pin_attempt_log (
  session_id uuid NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pin_attempt_log_session_time
  ON public.pin_attempt_log(session_id, attempted_at DESC);
GRANT ALL ON public.pin_attempt_log TO service_role;
ALTER TABLE public.pin_attempt_log ENABLE ROW LEVEL SECURITY;

-- 4. ensure_session_pin — assigns a stable 6-digit PIN
CREATE OR REPLACE FUNCTION public.ensure_session_pin(p_session_id uuid, p_session_token uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pin text;
  v_existing text;
  v_tries int := 0;
BEGIN
  PERFORM public._verify_session(p_session_id, p_session_token);
  SELECT pin INTO v_existing FROM public.guest_sessions WHERE id = p_session_id;
  IF v_existing IS NOT NULL THEN RETURN v_existing; END IF;

  LOOP
    v_tries := v_tries + 1;
    v_pin := lpad(floor(random() * 1000000)::int::text, 6, '0');
    BEGIN
      UPDATE public.guest_sessions SET pin = v_pin WHERE id = p_session_id AND pin IS NULL;
      IF FOUND THEN RETURN v_pin; END IF;
      -- Already had one from a race — return it.
      SELECT pin INTO v_existing FROM public.guest_sessions WHERE id = p_session_id;
      IF v_existing IS NOT NULL THEN RETURN v_existing; END IF;
    EXCEPTION WHEN unique_violation THEN
      -- collision on pin, try again
      NULL;
    END;
    IF v_tries > 12 THEN RAISE EXCEPTION 'pin_generation_failed'; END IF;
  END LOOP;
END $$;

-- 5. request_join_by_pin — validate and create pending request
CREATE OR REPLACE FUNCTION public.request_join_by_pin(
  p_session_id uuid, p_session_token uuid, p_pin text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_target public.guest_sessions;
  v_self   public.guest_sessions;
  v_recent_attempts int;
  v_pending int;
  v_request_id uuid;
BEGIN
  PERFORM public._verify_session(p_session_id, p_session_token);

  IF p_pin IS NULL OR p_pin !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'invalid_pin_format';
  END IF;

  -- Rate limit: 5 attempts per 5 minutes per session
  DELETE FROM public.pin_attempt_log WHERE attempted_at < now() - interval '30 minutes';
  SELECT count(*) INTO v_recent_attempts
    FROM public.pin_attempt_log
    WHERE session_id = p_session_id AND attempted_at > now() - interval '5 minutes';
  IF v_recent_attempts >= 5 THEN RAISE EXCEPTION 'rate_limited'; END IF;
  INSERT INTO public.pin_attempt_log(session_id) VALUES (p_session_id);

  -- Max 3 pending outbound requests
  SELECT count(*) INTO v_pending FROM public.pin_join_requests
    WHERE requester_session = p_session_id AND status = 'pending' AND expires_at > now();
  IF v_pending >= 3 THEN RAISE EXCEPTION 'too_many_pending'; END IF;

  SELECT * INTO v_self FROM public.guest_sessions WHERE id = p_session_id;

  IF v_self.pin = p_pin THEN RAISE EXCEPTION 'cannot_join_self'; END IF;

  SELECT * INTO v_target FROM public.guest_sessions WHERE pin = p_pin;
  IF NOT FOUND THEN RAISE EXCEPTION 'pin_not_found'; END IF;

  -- Target must be available (not in an active call)
  IF v_target.status = 'matched' OR v_target.current_match IS NOT NULL THEN
    RAISE EXCEPTION 'target_unavailable';
  END IF;
  IF v_target.last_seen < now() - interval '1 minute' THEN
    RAISE EXCEPTION 'target_offline';
  END IF;

  -- Deduplicate: one pending request per (requester, target)
  IF EXISTS (
    SELECT 1 FROM public.pin_join_requests
    WHERE requester_session = p_session_id AND target_session = v_target.id
      AND status = 'pending' AND expires_at > now()
  ) THEN
    RAISE EXCEPTION 'duplicate_request';
  END IF;

  INSERT INTO public.pin_join_requests(requester_session, target_session, pin)
    VALUES (p_session_id, v_target.id, p_pin)
    RETURNING id INTO v_request_id;

  -- Notify target
  PERFORM realtime.send(
    jsonb_build_object(
      'request_id', v_request_id,
      'requester_session_id', p_session_id,
      'requester_country', v_self.country,
      'requester_age_range', v_self.age_range,
      'requester_interests', to_jsonb(v_self.interests),
      'expires_at', (now() + interval '30 seconds')
    ),
    'pin_request',
    'pin_requests:' || v_target.id::text,
    false
  );

  RETURN jsonb_build_object('request_id', v_request_id, 'expires_at', (now() + interval '30 seconds'));
END $$;

-- 6. respond_join_request — accept or decline
CREATE OR REPLACE FUNCTION public.respond_join_request(
  p_session_id uuid, p_session_token uuid, p_request_id uuid, p_accept boolean
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req public.pin_join_requests;
  v_requester public.guest_sessions;
  v_target public.guest_sessions;
  v_match_id uuid;
BEGIN
  PERFORM public._verify_session(p_session_id, p_session_token);
  SELECT * INTO v_req FROM public.pin_join_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'request_not_found'; END IF;
  IF v_req.target_session <> p_session_id THEN RAISE EXCEPTION 'not_target'; END IF;
  IF v_req.status <> 'pending' THEN RAISE EXCEPTION 'not_pending'; END IF;
  IF v_req.expires_at < now() THEN
    UPDATE public.pin_join_requests SET status = 'expired' WHERE id = p_request_id;
    RAISE EXCEPTION 'request_expired';
  END IF;

  SELECT * INTO v_requester FROM public.guest_sessions WHERE id = v_req.requester_session;
  SELECT * INTO v_target FROM public.guest_sessions WHERE id = v_req.target_session;

  IF NOT p_accept THEN
    UPDATE public.pin_join_requests SET status = 'declined' WHERE id = p_request_id;
    PERFORM realtime.send(
      jsonb_build_object('request_id', p_request_id, 'status', 'declined'),
      'pin_response',
      'pin_requests:' || v_req.requester_session::text,
      false
    );
    RETURN jsonb_build_object('status', 'declined');
  END IF;

  -- Accept: neither side can be in an active call
  IF v_target.current_match IS NOT NULL OR v_requester.current_match IS NOT NULL THEN
    UPDATE public.pin_join_requests SET status = 'cancelled' WHERE id = p_request_id;
    RAISE EXCEPTION 'no_longer_available';
  END IF;

  -- Evict both from queue, create match
  DELETE FROM public.matchmaking_queue WHERE session_id IN (v_req.requester_session, v_req.target_session);

  INSERT INTO public.active_matches(session_a, session_b, status)
    VALUES (v_req.requester_session, v_req.target_session, 'pending')
    RETURNING id INTO v_match_id;

  UPDATE public.guest_sessions
    SET status = 'matched', current_match = v_match_id, last_seen = now()
    WHERE id IN (v_req.requester_session, v_req.target_session);

  UPDATE public.pin_join_requests SET status = 'accepted' WHERE id = p_request_id;

  -- Cancel any other pending requests touching either party
  UPDATE public.pin_join_requests SET status = 'cancelled'
    WHERE status = 'pending' AND id <> p_request_id
      AND (requester_session IN (v_req.requester_session, v_req.target_session)
        OR target_session   IN (v_req.requester_session, v_req.target_session));

  -- Requester is caller (they initiated). Broadcast to requester's matchmaking topic.
  PERFORM realtime.send(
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
  PERFORM realtime.send(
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

  -- Also confirm on the pin channel for cleanup on requester UI
  PERFORM realtime.send(
    jsonb_build_object('request_id', p_request_id, 'status', 'accepted', 'match_id', v_match_id),
    'pin_response',
    'pin_requests:' || v_req.requester_session::text,
    false
  );

  RETURN jsonb_build_object('status', 'accepted', 'match_id', v_match_id);
END $$;

-- 7. cancel_join_request — requester cancels
CREATE OR REPLACE FUNCTION public.cancel_join_request(
  p_session_id uuid, p_session_token uuid, p_request_id uuid
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_req public.pin_join_requests;
BEGIN
  PERFORM public._verify_session(p_session_id, p_session_token);
  SELECT * INTO v_req FROM public.pin_join_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  IF v_req.requester_session <> p_session_id THEN RAISE EXCEPTION 'not_requester'; END IF;
  IF v_req.status <> 'pending' THEN RETURN; END IF;
  UPDATE public.pin_join_requests SET status = 'cancelled' WHERE id = p_request_id;
  PERFORM realtime.send(
    jsonb_build_object('request_id', p_request_id, 'status', 'cancelled'),
    'pin_response',
    'pin_requests:' || v_req.target_session::text,
    false
  );
END $$;
