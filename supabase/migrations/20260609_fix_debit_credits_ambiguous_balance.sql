-- FIX: debit_credits threw `column reference "balance" is ambiguous` on EVERY
-- call, so no debit ever succeeded. The RETURNS TABLE(ok boolean, balance integer)
-- output column `balance` collided with user_credits.balance in the UPDATE's
-- unqualified `balance = balance - (...)`. Postgres couldn't tell the OUT var
-- from the column and aborted the function. reserveGeneration / debitLLM ignore
-- the RPC error, so the hard failure surfaced to users as a false
-- "You're out of credits." (grant_credits was unaffected — it qualifies its
-- column reads as user_credits.balance and has no `balance` OUT param.)
--
-- Fix: alias the target table (uc) and qualify the right-hand reads so they
-- resolve to the columns, not the OUT variable. Output signature is unchanged,
-- so callers and PostgREST keep reading `balance`.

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
