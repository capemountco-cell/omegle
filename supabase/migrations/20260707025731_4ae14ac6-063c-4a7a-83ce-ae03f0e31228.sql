
-- WALLETS
CREATE TABLE public.wallets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  anonymous_id uuid NOT NULL UNIQUE,
  balance integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT wallets_balance_nonneg CHECK (balance >= 0)
);
GRANT ALL ON public.wallets TO service_role;
ALTER TABLE public.wallets ENABLE ROW LEVEL SECURITY;
-- No policies: table is accessed only via SECURITY DEFINER RPCs and service_role webhook.

-- COIN LEDGER
CREATE TABLE public.coin_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  anonymous_id uuid NOT NULL,
  delta integer NOT NULL,
  reason text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  stripe_event_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX coin_ledger_anon_created_idx ON public.coin_ledger (anonymous_id, created_at DESC);
GRANT ALL ON public.coin_ledger TO service_role;
ALTER TABLE public.coin_ledger ENABLE ROW LEVEL SECURITY;

-- PROCESSED STRIPE EVENTS (idempotency)
CREATE TABLE public.processed_stripe_events (
  event_id text PRIMARY KEY,
  event_type text NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.processed_stripe_events TO service_role;
ALTER TABLE public.processed_stripe_events ENABLE ROW LEVEL SECURITY;

-- RPC: get_wallet_balance (public read of own balance)
CREATE OR REPLACE FUNCTION public.get_wallet_balance(p_anonymous_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE((SELECT balance FROM public.wallets WHERE anonymous_id = p_anonymous_id), 0);
$$;
GRANT EXECUTE ON FUNCTION public.get_wallet_balance(uuid) TO anon, authenticated;

-- RPC: spend_coins — session-token verified
CREATE OR REPLACE FUNCTION public.spend_coins(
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
  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'invalid_amount';
  END IF;
  IF p_reason IS NULL OR length(p_reason) = 0 OR length(p_reason) > 80 THEN
    RAISE EXCEPTION 'invalid_reason';
  END IF;
  PERFORM public._verify_session(p_session_id, p_session_token);
  SELECT anonymous_id INTO v_anon FROM public.guest_sessions WHERE id = p_session_id;
  IF v_anon IS NULL THEN RAISE EXCEPTION 'session_not_found'; END IF;

  INSERT INTO public.wallets (anonymous_id, balance)
    VALUES (v_anon, 0)
    ON CONFLICT (anonymous_id) DO NOTHING;

  UPDATE public.wallets
    SET balance = balance - p_amount, updated_at = now()
    WHERE anonymous_id = v_anon AND balance >= p_amount
    RETURNING balance INTO v_new_balance;

  IF v_new_balance IS NULL THEN
    RAISE EXCEPTION 'insufficient_balance';
  END IF;

  INSERT INTO public.coin_ledger (anonymous_id, delta, reason, metadata)
    VALUES (v_anon, -p_amount, p_reason, p_metadata);

  RETURN v_new_balance;
END $$;
GRANT EXECUTE ON FUNCTION public.spend_coins(uuid, uuid, integer, text, jsonb) TO anon, authenticated;

-- RPC: credit_coins_from_stripe — service_role only, idempotent on stripe_event_id
CREATE OR REPLACE FUNCTION public.credit_coins_from_stripe(
  p_anonymous_id uuid,
  p_amount integer,
  p_stripe_event_id text,
  p_event_type text,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_new_balance integer;
  v_inserted boolean;
BEGIN
  IF p_amount <= 0 THEN RAISE EXCEPTION 'invalid_amount'; END IF;

  -- Idempotency guard: insert event id; if already present, no-op.
  INSERT INTO public.processed_stripe_events (event_id, event_type)
    VALUES (p_stripe_event_id, p_event_type)
    ON CONFLICT (event_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 OR v_inserted IS NULL THEN
    SELECT balance INTO v_new_balance FROM public.wallets WHERE anonymous_id = p_anonymous_id;
    RETURN jsonb_build_object('credited', false, 'balance', COALESCE(v_new_balance, 0));
  END IF;

  INSERT INTO public.wallets (anonymous_id, balance)
    VALUES (p_anonymous_id, p_amount)
    ON CONFLICT (anonymous_id) DO UPDATE
      SET balance = public.wallets.balance + EXCLUDED.balance,
          updated_at = now()
    RETURNING balance INTO v_new_balance;

  INSERT INTO public.coin_ledger (anonymous_id, delta, reason, metadata, stripe_event_id)
    VALUES (p_anonymous_id, p_amount, 'stripe_checkout', p_metadata, p_stripe_event_id);

  RETURN jsonb_build_object('credited', true, 'balance', v_new_balance);
END $$;
-- Only service_role can call this; do NOT grant to anon/authenticated.
REVOKE ALL ON FUNCTION public.credit_coins_from_stripe(uuid, integer, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.credit_coins_from_stripe(uuid, integer, text, text, jsonb) TO service_role;
