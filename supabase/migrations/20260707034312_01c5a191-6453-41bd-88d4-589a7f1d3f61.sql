
CREATE OR REPLACE FUNCTION public.refund_coins(
  p_session_id uuid,
  p_session_token uuid,
  p_amount integer,
  p_reason text,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_anon uuid;
  v_new_balance integer;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;

  PERFORM public._verify_session(p_session_id, p_session_token);

  SELECT anonymous_id INTO v_anon
  FROM public.guest_sessions
  WHERE id = p_session_id;

  IF v_anon IS NULL THEN
    RAISE EXCEPTION 'session_not_found';
  END IF;

  INSERT INTO public.wallets (anonymous_id, balance)
  VALUES (v_anon, 0)
  ON CONFLICT (anonymous_id) DO NOTHING;

  UPDATE public.wallets
  SET balance = balance + p_amount,
      updated_at = now()
  WHERE anonymous_id = v_anon
  RETURNING balance INTO v_new_balance;

  INSERT INTO public.coin_ledger (anonymous_id, delta, reason, metadata)
  VALUES (v_anon, p_amount, p_reason, p_metadata);

  RETURN v_new_balance;
END;
$$;

GRANT EXECUTE ON FUNCTION public.refund_coins(uuid, uuid, integer, text, jsonb) TO anon, authenticated, service_role;
