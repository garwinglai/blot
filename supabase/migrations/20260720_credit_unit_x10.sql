-- Credit unit rescale: 1 credit = $0.01 COGS  ->  1 credit = $0.001 COGS.
--
-- WHY: at $0.01/credit the `max(1, ceil(cost * 100))` conversion rounded every
-- sub-cent action up to a full credit. A light chat turn costing $0.0021 billed
-- 1 credit (376% over) and background removal at $0.002 billed 400% over. It
-- also made cheaper models pointless to users: a 23% cheaper model still billed
-- 1 credit, so the saving never reached them. CREDITS_PER_USD is now 1000.
--
-- Dollar prices do NOT change ($45 Light / $99 Pro). Only the unit changes, so
-- every stored credit NUMBER must be multiplied by 10 to keep its real value.
-- Margin is untouched: credits are derived from actual COGS, so the markup is a
-- property of the plan price, not the unit.
--
-- ⚠️ DEPLOY ATOMICALLY WITH THE CODE. Between this migration and the deploy,
-- balances and the conversion rate disagree:
--   - migration first, code later  -> users hold 10x value, spend at old rate
--   - code first, migration later  -> every balance is instantly worth 1/10th
-- The second is the damaging direction. Prefer running this immediately BEFORE
-- the deploy completes, and keep the window short.
--
-- IDEMPOTENCY: this migration is NOT idempotent — running it twice multiplies
-- balances by 100. The guard below makes a second run a no-op by recording the
-- rescale in a marker table.

BEGIN;

CREATE TABLE IF NOT EXISTS public.billing_migrations (
  key         text PRIMARY KEY,
  applied_at  timestamptz NOT NULL DEFAULT now(),
  note        text
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.billing_migrations WHERE key = 'credit_unit_x10') THEN
    RAISE NOTICE 'credit_unit_x10 already applied — skipping (balances unchanged).';
    RETURN;
  END IF;

  -- Live balances. Both pools plus the STORED copy of the plan grant, which is
  -- only refreshed at renewal — leaving it at the old scale would make the
  -- settings usage bar read >100% used and would deny refunds to people who
  -- actually qualify (refundPolicy caps at 10% of monthly_grant).
  UPDATE public.user_credits
     SET balance              = balance * 10,
         subscription_balance = subscription_balance * 10,
         monthly_grant        = monthly_grant * 10;

  -- Referral rewards already paid out. Summed for the "credits earned" total,
  -- so old-scale rows would under-report against new-scale ones.
  UPDATE public.referrals
     SET reward_credits = reward_credits * 10
   WHERE reward_credits > 0;

  INSERT INTO public.billing_migrations (key, note)
  VALUES ('credit_unit_x10', 'CREDITS_PER_USD 100 -> 1000; balances, monthly_grant, referral rewards x10');
END $$;

COMMIT;

-- DELIBERATELY NOT MIGRATED: credit_ledger (delta, balance_after).
-- It is an immutable audit log of what actually happened at the time. Rewriting
-- history would misstate past events; est_cost_usd on each row is real dollars
-- and stays correct, which is what the revenue dashboard aggregates. The ledger
-- is therefore mixed-scale across this date by design — read delta alongside
-- est_cost_usd, not on its own.
