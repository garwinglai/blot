-- ─────────────────────────────────────────────────────────────────────────────
-- Credit peg rescale, part 2: payments.credits_granted
--
-- Run AFTER migrate-credit-peg-1000-to-100.sql. Separate file because that one
-- has already run and its re-run guard now (correctly) refuses.
--
-- ⚠️ THIS COLUMN WAS MISSED IN PART 1 AND IT IS NOT COSMETIC. `credits_granted`
-- looks like a historical receipt, so it reads as something you would want to
-- leave alone. It isn't — the refund path COMPUTES AGAINST IT LIVE:
--
--   api/billing/webhook/route.js, charge.refunded:
--     const frac       = charge.amount_refunded / charge.amount;
--     const targetClaw = Math.round((pay.credits_granted || 0) * frac);
--
-- So a full refund of the one $59 invoice on record would ask to claw back
-- 13,000 credits from a balance the rescale left at 2,928. clawbackCredits
-- clamps with Math.min(credits, balance), so it would not go negative — it would
-- just take EVERYTHING instead of the 1,300 it should. A 2.25x over-clawback of
-- real money, silent, with no error.
--
-- It compounds too: `alreadyClawed` in that same handler sums refund rows from
-- credit_ledger, which part 1 DID rescale. Leaving this column behind means the
-- two halves of one subtraction are denominated differently.
--
-- Also read (display only, but both would print 10x):
--   api/billing/history/route.js  — the credits column in payment history
--   app/admin/(dashboard)/testimonials/page.jsx
--
-- ⚠️ SCOPED BY TIMESTAMP, NOT BY VALUE. A "rescale anything over 10,000" rule
-- looks tidier and is wrong: at TOPUP_PER_CREDIT_USD = 0.05 the $500 maximum
-- top-up grants exactly 10,000 credits, so a legitimate future purchase would
-- land in range and get divided. The cutoff below is the moment part 1 ran.
-- Nothing after it is old-scale, and the set can therefore never grow.
--
-- FULL SCHEMA SWEEP, so the next peg change does not have to rediscover this.
-- Every credit-denominated column in `public`, and its disposition:
--
--   user_credits.balance                 ✅ part 1
--   user_credits.subscription_balance    ✅ part 1
--   user_credits.monthly_grant           ✅ part 1
--   credit_ledger.delta                  ✅ part 1
--   credit_ledger.balance_after          ✅ part 1
--   credit_ledger.metadata.from_rollover / .from_subscription / .would_have_charged
--                                        ✅ part 1 (read live by purchased_rollover_spent)
--   payments.credits_granted             ✅ THIS FILE (read live by the refund clawback)
--   referrals.reward_credits             — 0 rows, nothing to do
--   testimonials.credits_granted         — 2 rows, all 0, nothing to do
--
--   payments.amount_usd                  ❌ DOLLARS. Never touch.
--   credit_ledger.est_cost_usd           ❌ DOLLARS. Never touch — /admin/cogs
--                                           reconciles it against real invoices.
--
-- The two ❌ rows are the ones a careless "divide every number" pass would ruin.
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

DO $$
DECLARE v_rows int; v_max int;
BEGIN
  SELECT COUNT(*), COALESCE(MAX(credits_granted), 0) INTO v_rows, v_max
    FROM payments
   WHERE credits_granted > 0 AND created_at < '2026-08-31T00:00:00Z';

  IF v_rows = 0 THEN
    RAISE NOTICE 'Nothing to do: no pre-rescale payment rows with credits_granted.';
  ELSIF v_max < 10000 THEN
    RAISE EXCEPTION 'Already rescaled: largest pre-cutoff credits_granted is % (a pre-rescale plan grant is >= 13000). Refusing to divide twice.', v_max;
  END IF;
END $$;

UPDATE payments
   SET credits_granted = ROUND(credits_granted / 10.0)::int
 WHERE credits_granted > 0
   AND created_at < '2026-08-31T00:00:00Z';

-- Expected after: one subscription row, $59.00, credits_granted 1300.
-- amount_usd is DOLLARS and must be untouched at 59.00.
SELECT id, type, amount_usd, credits_granted, status, created_at
  FROM payments WHERE credits_granted > 0 ORDER BY created_at;

COMMIT;
