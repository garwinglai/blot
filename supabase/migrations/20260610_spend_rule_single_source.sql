-- ─────────────────────────────────────────────────────────────────────────────
-- Spend rule: single source of truth (2026-06-10)
--
-- Root fix, not a patch. "Can the user spend?" was decided in two places with two
-- different rules: debit_credits used a toggle-aware split, while the chat
-- pre-check used the raw total balance. That let two bugs through:
--   1. A free / lapsed user with the toggle off was BLOCKED from spending the
--      credits they paid for — the "hold back purchased" logic fired even though
--      they had no subscription pool to fall back from.
--   2. An active-sub user with the toggle off passed the chat pre-check (total > 0)
--      but then debited nothing — free chat.
--
-- The rule now lives in ONE place: purchased_held_back(). Both the atomic debit
-- and the pre-flight spendable check derive from it. Purchased (rollover) credits
-- are held back ONLY when the user has an active subscription AND turned
-- auto-spend off. Everyone else always spends purchased credits.
-- ─────────────────────────────────────────────────────────────────────────────

-- The one definition of the rule. IMMUTABLE so it inlines everywhere it's used.
-- null auto_spend is treated as on (the column default) → never held back.
CREATE OR REPLACE FUNCTION purchased_held_back(p_auto boolean, p_plan text, p_status text)
RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT (NOT COALESCE(p_auto, true))
     AND p_plan = 'pro'
     AND p_status IN ('active', 'canceling');
$$;

-- Pre-flight spendable amount for post-paid callers (chat can't just attempt a
-- debit before the turn runs). Read-only + SECURITY INVOKER, so RLS limits a
-- caller to their own row. Derives from the same helper as debit_credits.
CREATE OR REPLACE FUNCTION spendable_credits(p_user_id uuid)
RETURNS integer
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(uc.subscription_balance, 0)
       + (CASE WHEN purchased_held_back(uc.auto_spend_purchased, uc.plan, uc.subscription_status)
               THEN 0 ELSE COALESCE(uc.balance, 0) END)
  FROM user_credits uc
  WHERE uc.user_id = p_user_id;
$$;

-- Re-create the atomic gate to derive its spendable split from the SAME helper.
-- Signature unchanged → replaces in place, existing service_role-only grants kept.
CREATE OR REPLACE FUNCTION debit_credits(
  p_user_id uuid,
  p_amount integer,
  p_action text,
  p_model text,
  p_est_cost_usd numeric,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS TABLE(ok boolean, balance integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_sub int; v_roll int; v_total int; v_spendable int; v_from_sub int;
        v_auto boolean; v_plan text; v_status text;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN QUERY SELECT false, 0;
    RETURN;
  END IF;

  SELECT uc.subscription_balance, uc.balance, uc.auto_spend_purchased, uc.plan, uc.subscription_status
    INTO v_sub, v_roll, v_auto, v_plan, v_status
    FROM user_credits uc WHERE uc.user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0;
    RETURN;
  END IF;

  v_total := COALESCE(v_sub, 0) + COALESCE(v_roll, 0);
  -- Purchased pool only counts as spendable when it isn't held back.
  v_spendable := COALESCE(v_sub, 0)
    + (CASE WHEN purchased_held_back(v_auto, v_plan, v_status) THEN 0 ELSE COALESCE(v_roll, 0) END);

  IF v_spendable < p_amount THEN
    -- Return the SPENDABLE amount (not raw total) so post-paid floor logic drains
    -- only what the user actually allows, never the held-back purchased pool.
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
