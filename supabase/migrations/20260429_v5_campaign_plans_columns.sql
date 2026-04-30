-- ============================================================
-- v5 Phase A — campaign_plans: promote v5 fields out of plan_data JSONB
--
-- Source: BLOT-V5-ARCHITECTURE.md §3 (plan schema), §19 (schema additions).
-- Phase: A (database substrate, no behavior change).
--
-- Adds 5 columns promoted from plan_data JSONB for queryability:
--   - playbook_versions     JSONB  (pinned playbook versions per plan, §2)
--   - funnel_taxonomy_id    TEXT   (e.g. 'ecom_dtc_v1', §5)
--   - source_industry       TEXT   (frozen at approval, §4)
--   - source_sub_niche      TEXT
--   - source_business_model TEXT
--
-- All nullable. No backfill — Phase B writes these on plan creation; existing
-- v4 rows stay null and continue to read v4 fields from plan_data JSONB.
-- ============================================================

ALTER TABLE campaign_plans
  ADD COLUMN IF NOT EXISTS playbook_versions     JSONB DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS funnel_taxonomy_id    TEXT,
  ADD COLUMN IF NOT EXISTS source_industry       TEXT,
  ADD COLUMN IF NOT EXISTS source_sub_niche      TEXT,
  ADD COLUMN IF NOT EXISTS source_business_model TEXT;

COMMENT ON COLUMN campaign_plans.playbook_versions     IS 'v5: pinned playbook versions snapshot at plan approval. See BLOT-V5-ARCHITECTURE.md §2.';
COMMENT ON COLUMN campaign_plans.funnel_taxonomy_id    IS 'v5: funnel taxonomy id (e.g. ecom_dtc_v1). See BLOT-V5-ARCHITECTURE.md §5.';
COMMENT ON COLUMN campaign_plans.source_industry       IS 'v5: source_inputs_snapshot.industry promoted. See BLOT-V5-ARCHITECTURE.md §4.';
COMMENT ON COLUMN campaign_plans.source_sub_niche      IS 'v5: source_inputs_snapshot.sub_niche promoted. See BLOT-V5-ARCHITECTURE.md §4.';
COMMENT ON COLUMN campaign_plans.source_business_model IS 'v5: source_inputs_snapshot.business_model promoted. See BLOT-V5-ARCHITECTURE.md §4.';
