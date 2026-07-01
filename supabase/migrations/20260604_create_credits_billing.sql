-- Credit-based billing — fresh start.
-- Replaces the removed Stripe billing (services/stripe, api/billing, plans.js, etc.).
-- One unified credit meter: chat, image, and video all debit cost-weighted credits.
--
-- NOTE: sections 1 drops the orphaned old billing schema. The application code
-- that used it is already deleted and no code references these objects.

-- ── 1. Remove orphaned old billing schema ────────────────────────────
DROP TABLE IF EXISTS usage_tracking CASCADE;
DROP TABLE IF EXISTS daily_usage CASCADE;
DROP TABLE IF EXISTS subscriptions CASCADE;

DROP FUNCTION IF EXISTS increment_daily_usage(uuid, integer) CASCADE;
DROP FUNCTION IF EXISTS get_daily_usage(uuid) CASCADE;
DROP FUNCTION IF EXISTS get_usage_history(uuid, integer) CASCADE;
DROP FUNCTION IF EXISTS get_current_period_usage(uuid) CASCADE;
DROP FUNCTION IF EXISTS get_plan_token_limit(text) CASCADE;
DROP FUNCTION IF EXISTS update_user_token_limit() CASCADE;
DROP FUNCTION IF EXISTS get_usage_by_plan(uuid, timestamptz, timestamptz) CASCADE;
DROP FUNCTION IF EXISTS get_lifetime_usage(uuid) CASCADE;

ALTER TABLE user_profiles
  DROP COLUMN IF EXISTS subscription_status,
  DROP COLUMN IF EXISTS subscription_plan,
  DROP COLUMN IF EXISTS monthly_token_limit,
  DROP COLUMN IF EXISTS trial_plan,
  DROP COLUMN IF EXISTS trial_started_at,
  DROP COLUMN IF EXISTS trial_ends_at,
  DROP COLUMN IF EXISTS stripe_customer_id,
  DROP COLUMN IF EXISTS stripe_subscription_id;

-- ── 2. user_credits — balance + plan + billing identity (one row per user) ──
CREATE TABLE user_credits (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  plan text NOT NULL DEFAULT 'free',              -- 'free' | 'pro'
  balance integer NOT NULL DEFAULT 0,             -- current spendable credits
  monthly_grant integer NOT NULL DEFAULT 0,       -- credits re-granted each renewal (0 for free)
  period_start timestamptz,                        -- current billing period
  period_end timestamptz,
  early_bird boolean NOT NULL DEFAULT false,       -- locked +50% cohort
  stripe_customer_id text UNIQUE,
  stripe_subscription_id text,
  subscription_status text NOT NULL DEFAULT 'inactive', -- inactive|active|past_due|canceled
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ── 3. credit_ledger — append-only audit of every credit movement ──
CREATE TABLE credit_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  delta integer NOT NULL,                          -- + grant/topup/refund, - debit
  reason text NOT NULL,                            -- grant_signup|grant_monthly|topup|debit|refund|adjust
  action text,                                     -- 'chat'|'image'|'video' (debits)
  model text,                                      -- model/slug used (debits)
  est_cost_usd numeric(10,5),                      -- what WE pay (COGS) for this action
  balance_after integer NOT NULL,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_credit_ledger_user ON credit_ledger(user_id, created_at DESC);
CREATE INDEX idx_credit_ledger_reason ON credit_ledger(reason);

-- ── 4. payments — what we EARN (subscriptions + top-ups), for revenue/profit ──
CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL,                              -- 'subscription' | 'topup'
  stripe_payment_intent_id text UNIQUE,
  stripe_invoice_id text,
  amount_usd numeric(10,2) NOT NULL,
  credits_granted integer NOT NULL DEFAULT 0,
  refunded_usd numeric(10,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'paid',             -- paid|refunded|partially_refunded|disputed
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_payments_user ON payments(user_id, created_at DESC);
CREATE INDEX idx_payments_status ON payments(status);

-- ── 5. debit_credits — atomic spend, no overspend under concurrency ──
-- Single UPDATE guarded by `balance >= amount` so two simultaneous generations
-- can't both spend the last credit. Returns ok=false (no debit) if insufficient.
CREATE OR REPLACE FUNCTION debit_credits(
  p_user_id uuid,
  p_amount integer,
  p_action text,
  p_model text,
  p_est_cost_usd numeric,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS TABLE(ok boolean, balance integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_new integer;
BEGIN
  UPDATE user_credits
    SET balance = balance - p_amount, updated_at = now()
    WHERE user_id = p_user_id AND balance >= p_amount
    RETURNING balance INTO v_new;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, COALESCE((SELECT uc.balance FROM user_credits uc WHERE uc.user_id = p_user_id), 0);
    RETURN;
  END IF;

  INSERT INTO credit_ledger(user_id, delta, reason, action, model, est_cost_usd, balance_after, metadata)
    VALUES (p_user_id, -p_amount, 'debit', p_action, p_model, p_est_cost_usd, v_new, p_metadata);

  RETURN QUERY SELECT true, v_new;
END $$;

-- ── 6. grant_credits — add credits (signup, monthly, topup, refund reversal) ──
-- Negative p_amount is allowed (e.g. refund clawing back unused credits); balance
-- floors at 0 so a refund never drives it negative.
CREATE OR REPLACE FUNCTION grant_credits(
  p_user_id uuid,
  p_amount integer,
  p_reason text,
  p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_new integer;
BEGIN
  INSERT INTO user_credits(user_id, balance)
    VALUES (p_user_id, GREATEST(p_amount, 0))
    ON CONFLICT (user_id)
    DO UPDATE SET balance = GREATEST(user_credits.balance + p_amount, 0), updated_at = now()
    RETURNING balance INTO v_new;

  INSERT INTO credit_ledger(user_id, delta, reason, balance_after, metadata)
    VALUES (p_user_id, p_amount, p_reason, v_new, p_metadata);

  RETURN v_new;
END $$;

-- ── 7. Row-level security ────────────────────────────────────────────
-- Users read their own rows; all writes go through the SECURITY DEFINER RPCs
-- or the service role (server). No client-side write policies.
ALTER TABLE user_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE credit_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "read own credits" ON user_credits FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "read own ledger" ON credit_ledger FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "read own payments" ON payments FOR SELECT USING (auth.uid() = user_id);
