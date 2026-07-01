-- ─────────────────────────────────────────────────────────────────────────────
-- Billing security hardening (2026-06-10)
--
-- C1 (CRITICAL): grant_credits / reset_monthly_credits / debit_credits were
-- SECURITY DEFINER with EXECUTE granted to PUBLIC (anon + authenticated). Any
-- holder of the public anon key could call them over PostgREST and mint
-- unlimited credits (grant_credits directly, or debit_credits with a negative
-- amount). Revoke EXECUTE from everyone except service_role, which is what all
-- server-side callers use. Also harden debit_credits to reject non-positive
-- amounts as defense-in-depth.
--
-- M1: add a processed-events table so the Stripe webhook can dedupe redelivered
-- events (Stripe delivery is at-least-once).
-- ─────────────────────────────────────────────────────────────────────────────

-- Defense-in-depth: a debit must be a positive amount. A negative amount would
-- otherwise INCREASE a balance (credit minting). Output signature unchanged.
CREATE OR REPLACE FUNCTION debit_credits(
  p_user_id uuid,
  p_amount integer,
  p_action text,
  p_model text,
  p_est_cost_usd numeric,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS TABLE(ok boolean, balance integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_sub int; v_roll int; v_total int; v_from_sub int;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN QUERY SELECT false, 0;
    RETURN;
  END IF;

  SELECT uc.subscription_balance, uc.balance INTO v_sub, v_roll
    FROM user_credits uc WHERE uc.user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0;
    RETURN;
  END IF;

  v_total := COALESCE(v_sub, 0) + COALESCE(v_roll, 0);
  IF v_total < p_amount THEN
    RETURN QUERY SELECT false, v_total;
    RETURN;
  END IF;

  v_from_sub := LEAST(COALESCE(v_sub, 0), p_amount);
  UPDATE user_credits uc
    SET subscription_balance = uc.subscription_balance - v_from_sub,
        balance = uc.balance - (p_amount - v_from_sub),
        updated_at = now()
    WHERE uc.user_id = p_user_id;

  INSERT INTO credit_ledger(user_id, delta, reason, action, model, est_cost_usd, balance_after, metadata)
    VALUES (p_user_id, -p_amount, 'debit', p_action, p_model, p_est_cost_usd, v_total - p_amount, p_metadata);

  RETURN QUERY SELECT true, v_total - p_amount;
END $$;

-- C1: lock down EXECUTE. Only service_role (the server-side admin client) may call.
REVOKE EXECUTE ON FUNCTION public.grant_credits(uuid, integer, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.reset_monthly_credits(uuid, integer, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.debit_credits(uuid, integer, text, text, numeric, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_credits(uuid, integer, text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.reset_monthly_credits(uuid, integer, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.debit_credits(uuid, integer, text, text, numeric, jsonb) TO service_role;

-- M1: webhook event dedupe (service-role only; RLS on with no policies so anon/
-- authenticated cannot read or write it).
CREATE TABLE IF NOT EXISTS public.processed_stripe_events (
  event_id text PRIMARY KEY,
  type text,
  processed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.processed_stripe_events ENABLE ROW LEVEL SECURITY;
