-- ─────────────────────────────────────────────────────────────────────────────
-- Light plan billing (2026-07-19)
--
-- Two changes needed to support a second paid tier ($45 Light + $99 Pro):
--
--  1. user_credits.pending_plan — the plan an account switches TO at period end
--     (a scheduled downgrade). NULL means no pending change. The change-plan API
--     sets it; grantMonthlyCredits clears it at the renewal that applies the change.
--
--  2. purchased_held_back() previously hardcoded `p_plan = 'pro'`, so a Light
--     subscriber who turned auto-spend off would NOT have their purchased credits
--     held back the way a Pro subscriber does. Widen it to any paid plan
--     (anything that isn't 'free'). spendable_credits() and debit_credits() both
--     derive from this helper, so this one change fixes the gate everywhere.
-- ─────────────────────────────────────────────────────────────────────────────

ALTER TABLE user_credits
  ADD COLUMN IF NOT EXISTS pending_plan text;

COMMENT ON COLUMN user_credits.pending_plan IS
  'Plan this account downgrades to at period end (scheduled via a Stripe subscription schedule). NULL = no pending change.';

-- Hold back purchased (rollover) credits for ANY paid plan with auto-spend off,
-- not just Pro. IMMUTABLE so it still inlines everywhere it's used.
CREATE OR REPLACE FUNCTION purchased_held_back(p_auto boolean, p_plan text, p_status text)
RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
  SELECT (NOT COALESCE(p_auto, true))
     AND COALESCE(p_plan, 'free') <> 'free'
     AND p_status IN ('active', 'canceling');
$$;
