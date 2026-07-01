-- Wizard collapse (BLOT-GENERIC-STRATEGIST-PLAN.md §4.5 / §6): collapse the
-- campaign_plans.status ladder from draft → approved → creatives_approved →
-- pushed down to draft → pushed. The plan is now a single live panel that stays
-- editable in `draft` until push; push runs the cohort→Meta bridge itself, so
-- the intermediate "approved" / "creatives_approved" gates no longer exist.
--
-- Preconditions (met before applying, 2026-06-03):
--   • New draft→pushed flow verified end-to-end in the running app.
--   • Legacy status writers retired: /api/plans/[id]/approve and
--     /api/plans/[id]/approve-creatives routes deleted; dead approvePlan wiring
--     removed. No code writes 'approved' or 'creatives_approved' anymore.
--
-- 1. Collapse in-flight pre-push rows into the live draft model. As of apply
--    time these were 8 'approved' + 1 'creatives_approved' — all pre-push, none
--    live on Meta. plan_data + any bridged creatives are preserved; push
--    re-bridges from the cohort. No Meta-side state changes.
UPDATE public.campaign_plans
  SET status = 'draft'
  WHERE status IN ('approved', 'creatives_approved');

-- 2. Tighten the constraint to the two-state model.
ALTER TABLE public.campaign_plans
  DROP CONSTRAINT IF EXISTS campaign_plans_status_check;
ALTER TABLE public.campaign_plans
  ADD  CONSTRAINT campaign_plans_status_check
  CHECK (status IN ('draft', 'pushed'));

COMMENT ON TABLE public.campaign_plans IS
  'Structured campaign plans; status collapsed to the live model: draft (editable) -> pushed (live on Meta).';

-- Down (manual): restore the permissive constraint. The approved/creatives_approved
-- distinction is intentionally not recoverable — collapsing the ladder is one-way.
--   ALTER TABLE public.campaign_plans DROP CONSTRAINT campaign_plans_status_check;
--   ALTER TABLE public.campaign_plans ADD  CONSTRAINT campaign_plans_status_check
--     CHECK (status IN ('draft','approved','creatives_approved','pushed'));
