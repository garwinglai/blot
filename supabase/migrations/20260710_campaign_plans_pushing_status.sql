-- Add a transient `pushing` status to campaign_plans so the push route can take an
-- atomic launch claim (draft -> pushing -> pushed).
--
-- Why: /api/plans/[id]/push guarded double-launch with a plain SELECT + in-memory
-- status check, then flipped to `pushed` only after creating the Meta campaigns. Two
-- concurrent requests (double-click, retry, two tabs) both passed the check and both
-- created real Meta campaigns = double spend. The fix claims `pushing` via a
-- conditional UPDATE before any Meta call; exactly one request wins, the loser aborts.
-- On failure the route releases the claim back to `draft` so the user can retry.
--
-- Additive only: widens the CHECK to allow the new value. No data changes.
ALTER TABLE public.campaign_plans
  DROP CONSTRAINT IF EXISTS campaign_plans_status_check;
ALTER TABLE public.campaign_plans
  ADD  CONSTRAINT campaign_plans_status_check
  CHECK (status IN ('draft', 'pushing', 'pushed'));

COMMENT ON TABLE public.campaign_plans IS
  'Structured campaign plans; status: draft (editable) -> pushing (launch in flight, transient) -> pushed (live on Meta).';

-- Down (manual): any rows stuck in `pushing` from an interrupted launch must be reset
-- to `draft` before re-tightening.
--   UPDATE public.campaign_plans SET status = 'draft' WHERE status = 'pushing';
--   ALTER TABLE public.campaign_plans DROP CONSTRAINT campaign_plans_status_check;
--   ALTER TABLE public.campaign_plans ADD  CONSTRAINT campaign_plans_status_check
--     CHECK (status IN ('draft','pushed'));
