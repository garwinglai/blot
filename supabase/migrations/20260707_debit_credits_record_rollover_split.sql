-- Record which pool each debit drew from, so the "Purchased credits" usage bar
-- can measure spend directly instead of reconstructing it from lifetime grants.
--
-- Why: the bar computed `used = lifetime_purchased_grants - current_balance`.
-- That underflows to 0 on any account whose `balance` predates the two-bucket
-- split (legacy single-pool credits aren't tagged as purchases), so the bar sat
-- pinned at 0% no matter how much of the purchased pool was spent.
--
-- Fix: stamp each debit's rollover (purchased) portion into the ledger metadata.
-- The status route then derives `purchased_spent` from these tags and shows
-- `spent / (spent + balance)` — identical to the old number on a clean account,
-- but correct going forward on legacy ones. Only NEW debits are tagged; historical
-- purchased spend stays uncounted (unrecoverable without a per-debit split).
--
-- This is a metadata-only addition. The debit math (spend expiring pool first,
-- then the non-held-back purchased pool) is byte-for-byte the live definition.

CREATE OR REPLACE FUNCTION public.debit_credits(
  p_user_id uuid,
  p_amount integer,
  p_action text,
  p_model text,
  p_est_cost_usd numeric,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS TABLE(ok boolean, balance integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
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

  -- Stamp the pool split so the purchased-usage bar can sum `from_rollover`.
  INSERT INTO credit_ledger(user_id, delta, reason, action, model, est_cost_usd, balance_after, metadata)
    VALUES (p_user_id, -p_amount, 'debit', p_action, p_model, p_est_cost_usd, v_total - p_amount,
            p_metadata || jsonb_build_object(
              'from_subscription', v_from_sub,
              'from_rollover', p_amount - v_from_sub));

  RETURN QUERY SELECT true, v_total - p_amount;
END $function$;

-- Sum the purchased-pool portion of a user's debits — the numerator for the
-- "Purchased credits" usage bar. SECURITY INVOKER so it respects credit_ledger
-- RLS (a caller only ever sums their own rows). Untagged legacy debits (no
-- `from_rollover` key) contribute 0, so the bar counts spend from this fix on.
CREATE OR REPLACE FUNCTION public.purchased_rollover_spent(p_user_id uuid)
RETURNS integer
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'public' AS $function$
  SELECT COALESCE(SUM((metadata->>'from_rollover')::int), 0)::int
  FROM credit_ledger
  WHERE user_id = p_user_id
    AND reason = 'debit'
    AND metadata ? 'from_rollover';
$function$;

GRANT EXECUTE ON FUNCTION public.purchased_rollover_spent(uuid) TO authenticated;
