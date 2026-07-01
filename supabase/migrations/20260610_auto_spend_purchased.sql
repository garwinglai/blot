-- ─────────────────────────────────────────────────────────────────────────────
-- Auto-spend purchased credits toggle (2026-06-10)
--
-- Adds a per-user preference controlling whether the purchased (rollover) pool is
-- spent automatically once subscription/plan credits run out. Default true keeps
-- today's behavior (debit_credits has always dipped into purchased after plan).
-- When false, a debit may only draw from the subscription pool and fails once
-- that's exhausted — the purchased pool is held back.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE public.user_credits
  ADD COLUMN IF NOT EXISTS auto_spend_purchased boolean NOT NULL DEFAULT true;

-- Re-create debit_credits to honor the preference. Spendable = subscription pool,
-- plus the purchased pool ONLY when auto_spend_purchased is on. On insufficient
-- funds we return the SPENDABLE amount (not the raw total) so post-paid callers
-- floor to what the user actually allows, never the held-back purchased credits.
CREATE OR REPLACE FUNCTION debit_credits(
  p_user_id uuid,
  p_amount integer,
  p_action text,
  p_model text,
  p_est_cost_usd numeric,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS TABLE(ok boolean, balance integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_sub int; v_roll int; v_total int; v_spendable int; v_from_sub int; v_auto boolean;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN QUERY SELECT false, 0;
    RETURN;
  END IF;

  SELECT uc.subscription_balance, uc.balance, COALESCE(uc.auto_spend_purchased, true)
    INTO v_sub, v_roll, v_auto
    FROM user_credits uc WHERE uc.user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0;
    RETURN;
  END IF;

  v_total := COALESCE(v_sub, 0) + COALESCE(v_roll, 0);
  -- Purchased pool only counts as spendable when the user opted in.
  v_spendable := COALESCE(v_sub, 0) + (CASE WHEN v_auto THEN COALESCE(v_roll, 0) ELSE 0 END);

  IF v_spendable < p_amount THEN
    RETURN QUERY SELECT false, v_spendable;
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
