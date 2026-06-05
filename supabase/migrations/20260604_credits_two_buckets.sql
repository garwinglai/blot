-- Rollover model: ONLY subscription credits expire. Free signup credits,
-- purchased top-ups, and any grants all ROLL OVER.
--
--   balance               = ROLLOVER pool (free + purchased + grants). Persists.
--   subscription_balance  = EXPIRING pool (monthly plan grant). Reset on renewal.
--
-- Spending draws down the EXPIRING subscription pool first, then the rollover
-- pool, so nothing expires that didn't have to.
--
-- Idempotent: safe whether or not an earlier "topup_balance" draft was applied.

ALTER TABLE user_credits ADD COLUMN IF NOT EXISTS subscription_balance integer NOT NULL DEFAULT 0;

-- If an earlier draft added topup_balance, fold it into the rollover balance and drop it.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'user_credits' AND column_name = 'topup_balance'
  ) THEN
    UPDATE user_credits SET balance = balance + topup_balance WHERE topup_balance <> 0;
    ALTER TABLE user_credits DROP COLUMN topup_balance;
  END IF;
END $$;

-- ── debit: spend the EXPIRING subscription pool first, then rollover. ──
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
  UPDATE user_credits
    SET subscription_balance = subscription_balance - v_from_sub,
        balance = balance - (p_amount - v_from_sub),
        updated_at = now()
    WHERE user_id = p_user_id;

  INSERT INTO credit_ledger(user_id, delta, reason, action, model, est_cost_usd, balance_after, metadata)
    VALUES (p_user_id, -p_amount, 'debit', p_action, p_model, p_est_cost_usd, v_total - p_amount, p_metadata);

  RETURN QUERY SELECT true, v_total - p_amount;
END $$;

-- ── grant: bucket 'subscription' → expiring pool; anything else → rollover. ──
DROP FUNCTION IF EXISTS grant_credits(uuid, integer, text, jsonb);
CREATE OR REPLACE FUNCTION grant_credits(
  p_user_id uuid,
  p_amount integer,
  p_reason text,
  p_bucket text DEFAULT 'rollover',
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_total int;
BEGIN
  IF p_bucket = 'subscription' THEN
    INSERT INTO user_credits(user_id, subscription_balance) VALUES (p_user_id, GREATEST(p_amount, 0))
      ON CONFLICT (user_id)
      DO UPDATE SET subscription_balance = GREATEST(user_credits.subscription_balance + p_amount, 0), updated_at = now();
  ELSE
    INSERT INTO user_credits(user_id, balance) VALUES (p_user_id, GREATEST(p_amount, 0))
      ON CONFLICT (user_id)
      DO UPDATE SET balance = GREATEST(user_credits.balance + p_amount, 0), updated_at = now();
  END IF;

  SELECT balance + subscription_balance INTO v_total FROM user_credits WHERE user_id = p_user_id;
  INSERT INTO credit_ledger(user_id, delta, reason, balance_after, metadata)
    VALUES (p_user_id, p_amount, p_reason, v_total, p_metadata || jsonb_build_object('bucket', p_bucket));
  RETURN v_total;
END $$;

-- ── monthly reset on renewal: SET the EXPIRING pool to the grant; rollover untouched. ──
CREATE OR REPLACE FUNCTION reset_monthly_credits(
  p_user_id uuid,
  p_amount integer,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_old int; v_total int;
BEGIN
  SELECT subscription_balance INTO v_old FROM user_credits WHERE user_id = p_user_id;
  INSERT INTO user_credits(user_id, subscription_balance) VALUES (p_user_id, p_amount)
    ON CONFLICT (user_id) DO UPDATE SET subscription_balance = p_amount, updated_at = now();

  SELECT balance + subscription_balance INTO v_total FROM user_credits WHERE user_id = p_user_id;
  INSERT INTO credit_ledger(user_id, delta, reason, balance_after, metadata)
    VALUES (p_user_id, p_amount - COALESCE(v_old, 0), 'grant_monthly', v_total,
            p_metadata || jsonb_build_object('bucket', 'subscription', 'reset', true));
  RETURN v_total;
END $$;
