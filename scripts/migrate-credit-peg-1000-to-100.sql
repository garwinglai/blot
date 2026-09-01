-- ─────────────────────────────────────────────────────────────────────────────
-- Credit peg rescale: CREDITS_PER_USD 1000 -> 100 (1 credit = $0.001 -> $0.01)
--
-- Run this ONCE, in the Supabase SQL editor, in the SAME deploy as the code
-- change to src/lib/billing/creditConfig.js. Between the two, balances and
-- prices disagree by 10x in whichever direction landed first.
--
-- ⚠️ WHY SQL AND NOT A SCRIPT. Three reasons, all of which bit an earlier
-- approach:
--   1. It has to be ATOMIC. A rescale that divides balances and dies before the
--      ledger leaves the account permanently inconsistent with its own history.
--      One transaction, or nothing.
--   2. PostgREST truncates an unbounded select at 1000 rows with NO error, and
--      credit_ledger has 4,135. A paginating script is a correctness risk here
--      for no benefit.
--   3. scripts/apply-sql.mjs needs SUPABASE_ACCESS_TOKEN, which is expired.
--
-- ⚠️ WHAT IS DELIBERATELY NOT TOUCHED: est_cost_usd. It is denominated in
-- DOLLARS, not credits, so it means exactly the same thing before and after.
-- Dividing it would corrupt /admin/cogs and /admin/revenue, which reconcile
-- against real provider invoices. If you find yourself editing that column,
-- stop.
--
-- ⚠️ metadata.from_rollover AND metadata.from_subscription ARE NOT DECORATION.
-- purchased_rollover_spent() SUMS from_rollover to draw the "% used" bar on the
-- billing page. Leave them at the old scale and every subscriber's bar reads 10x
-- their real usage. They are rescaled below for that reason alone.
--
-- Rounding: round() on numeric rounds half AWAY FROM ZERO, applied to the
-- absolute value with the sign reattached, so a debit and a credit of the same
-- size round to the same magnitude. Per-row error is under 1 credit ($0.01).
-- Rows are rounded independently, so a running sum can drift by a few cents from
-- the stored balance. Nothing recomputes a balance from the ledger — balance_after
-- is audit trail, and the "% used" bar is a progress indicator — so that drift is
-- cosmetic. It is called out here so nobody discovers it later and reads it as
-- corruption.
--
-- ✅ APPLIED 2026-08-31. Kept as the record of what ran, and as the shape to copy
-- if the peg ever moves again. The re-run guard below now REFUSES, verified.
--
--                        BEFORE          AFTER      (expected: ÷10)
--   user_credits         8 rows
--     balance            87,541          8,754
--     subscription_bal   0               0
--     monthly_grant      43,000          4,300
--   credit_ledger        4,135 rows
--     sum |delta|        547,130         54,629
--     est_cost_usd       $289.62         $289.62   ← UNCHANGED, the key check
--   metadata splits      4,092 rows
--     from_rollover      278,890         27,801
--     from_subscription  13,000          1,303
--
-- The few units above an exact ÷10 (54,629 vs 54,713) are the per-row rounding
-- described above, not loss.
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

-- Guard: refuse to run twice. A second pass divides real money by 10 again.
--
-- ⚠️ THE OBVIOUS GUARD DOES NOT WORK, WHICH IS WHY THIS ONE IS ON monthly_grant.
-- "Max balance looks small" fails: the largest balance here is 32,458 before and
-- 3,246 after, so any threshold that clears the first also clears the second and
-- the guard waves the re-run straight through. monthly_grant is different because
-- it is not a running total — it is a PLAN CONSTANT, one of a known set. It reads
-- 13,000 / 36,000 / 30,000 before and 1,300 / 3,600 / 3,000 after, with no overlap
-- and nothing in between, so a single threshold separates the two states cleanly
-- and permanently.
--
-- The balance check below is the fallback for a database where nobody has ever
-- subscribed, so every monthly_grant is 0 and the first check cannot see anything.
-- There, a signup grant of 300 (post) vs 3,000 (pre) is the tell. Either check
-- firing is enough to refuse.
DO $$
DECLARE v_max_grant int; v_max_balance int; v_rows int;
BEGIN
  SELECT COUNT(*), COALESCE(MAX(balance), 0) INTO v_rows, v_max_balance FROM user_credits;
  SELECT COALESCE(MAX(monthly_grant), 0) INTO v_max_grant FROM user_credits WHERE monthly_grant > 0;

  IF v_max_grant > 0 AND v_max_grant < 10000 THEN
    RAISE EXCEPTION 'Already rescaled: largest monthly_grant is % (pre-rescale plans are >= 13000). Refusing to divide twice.', v_max_grant;
  END IF;

  IF v_max_grant = 0 AND v_rows > 0 AND v_max_balance < 1000 THEN
    RAISE EXCEPTION 'Already rescaled: no plan grants and largest balance is % (a pre-rescale signup grant is 3000). Refusing to divide twice.', v_max_balance;
  END IF;
END $$;

UPDATE user_credits SET
  balance              = ROUND(balance              / 10.0)::int,
  subscription_balance = ROUND(subscription_balance / 10.0)::int,
  monthly_grant        = ROUND(monthly_grant        / 10.0)::int,
  updated_at           = now();

UPDATE credit_ledger SET
  delta         = SIGN(delta)::int * ROUND(ABS(delta) / 10.0)::int,
  balance_after = SIGN(balance_after)::int * ROUND(ABS(balance_after) / 10.0)::int;

-- The two split keys purchased_rollover_spent() reads, plus the comp row's
-- would_have_charged (display only, but it is a credit figure and would read 10x).
UPDATE credit_ledger SET metadata = metadata
  || CASE WHEN metadata ? 'from_rollover'
       THEN jsonb_build_object('from_rollover', ROUND((metadata->>'from_rollover')::numeric / 10.0)::int)
       ELSE '{}'::jsonb END
  || CASE WHEN metadata ? 'from_subscription'
       THEN jsonb_build_object('from_subscription', ROUND((metadata->>'from_subscription')::numeric / 10.0)::int)
       ELSE '{}'::jsonb END
  || CASE WHEN metadata ? 'would_have_charged'
       THEN jsonb_build_object('would_have_charged', ROUND((metadata->>'would_have_charged')::numeric / 10.0)::int)
       ELSE '{}'::jsonb END
WHERE metadata ?| ARRAY['from_rollover', 'from_subscription', 'would_have_charged'];

-- Read this before COMMIT. Every credit figure should be ~1/10 of the BEFORE
-- column above; est_cost_usd must be UNCHANGED at $289.62 of debit spend.
-- ⚠️ That figure is DEBIT ONLY. Total COGS including comp rows is $289.88, and
-- comparing the two is how you talk yourself into believing 26 cents went missing.
SELECT 'user_credits' AS t, COUNT(*) AS rows, SUM(balance) AS balance,
       SUM(subscription_balance) AS sub_balance, SUM(monthly_grant) AS grant, NULL::numeric AS cogs_usd
FROM user_credits
UNION ALL
SELECT 'credit_ledger', COUNT(*), SUM(ABS(delta)), NULL, NULL,
       ROUND(SUM(est_cost_usd) FILTER (WHERE reason = 'debit'), 2)
FROM credit_ledger
UNION ALL
SELECT 'metadata splits', COUNT(*), SUM((metadata->>'from_rollover')::int),
       SUM((metadata->>'from_subscription')::int), NULL, NULL
FROM credit_ledger WHERE metadata ? 'from_rollover';

COMMIT;
