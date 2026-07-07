-- Return the pool split from debit_credits so a failed generation can be refunded
-- to the SAME pool(s) it drew from. Previously refundGeneration always credited
-- the subscription pool, so a purchased-credit generation that failed refunded
-- into plan credits — the user got the credit back, but in the wrong bucket
-- (and it skewed the purchased-usage bar).
--
-- Adds two OUT columns (from_subscription, from_rollover). Changing a function's
-- return type requires DROP + CREATE. The body is otherwise identical to the live
-- definition (spend expiring pool first, then the non-held-back purchased pool,
-- and stamp the split into the ledger). EXECUTE is restored to service_role only,
-- matching the security-hardening grant (anon/authenticated cannot call it).
--
-- Backward compatible: existing callers that read only {ok, balance} keep working
-- (extra columns are ignored); refundGeneration falls back to the old behavior
-- when the split is absent, so app-before-migration and migration-before-app are
-- both safe.

DROP FUNCTION IF EXISTS public.debit_credits(uuid, integer, text, text, numeric, jsonb);

CREATE FUNCTION public.debit_credits(
  p_user_id uuid,
  p_amount integer,
  p_action text,
  p_model text,
  p_est_cost_usd numeric,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS TABLE(ok boolean, balance integer, from_subscription integer, from_rollover integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE v_sub int; v_roll int; v_total int; v_spendable int; v_from_sub int; v_from_roll int;
        v_auto boolean; v_plan text; v_status text;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN QUERY SELECT false, 0, 0, 0;
    RETURN;
  END IF;

  SELECT uc.subscription_balance, uc.balance, uc.auto_spend_purchased, uc.plan, uc.subscription_status
    INTO v_sub, v_roll, v_auto, v_plan, v_status
    FROM user_credits uc WHERE uc.user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN QUERY SELECT false, 0, 0, 0;
    RETURN;
  END IF;

  v_total := COALESCE(v_sub, 0) + COALESCE(v_roll, 0);
  -- Purchased pool only counts as spendable when it isn't held back.
  v_spendable := COALESCE(v_sub, 0)
    + (CASE WHEN purchased_held_back(v_auto, v_plan, v_status) THEN 0 ELSE COALESCE(v_roll, 0) END);

  IF v_spendable < p_amount THEN
    RETURN QUERY SELECT false, v_spendable, 0, 0;
    RETURN;
  END IF;

  v_from_sub := LEAST(COALESCE(v_sub, 0), p_amount);
  v_from_roll := p_amount - v_from_sub;
  UPDATE user_credits uc
    SET subscription_balance = uc.subscription_balance - v_from_sub,
        balance = uc.balance - v_from_roll,
        updated_at = now()
    WHERE uc.user_id = p_user_id;

  INSERT INTO credit_ledger(user_id, delta, reason, action, model, est_cost_usd, balance_after, metadata)
    VALUES (p_user_id, -p_amount, 'debit', p_action, p_model, p_est_cost_usd, v_total - p_amount,
            p_metadata || jsonb_build_object('from_subscription', v_from_sub, 'from_rollover', v_from_roll));

  RETURN QUERY SELECT true, v_total - p_amount, v_from_sub, v_from_roll;
END $function$;

REVOKE EXECUTE ON FUNCTION public.debit_credits(uuid, integer, text, text, numeric, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.debit_credits(uuid, integer, text, text, numeric, jsonb) TO service_role;
