-- 20260428_add_meta_inferred_plans.sql
-- Distinguish chat-authored plans from plans inferred retroactively from
-- existing Meta campaigns + track the analysis lifecycle for the retrofit
-- "Analyze now" flow.

ALTER TABLE campaign_plans
  ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'blot_authored'
    CHECK (source IN ('blot_authored', 'meta_inferred')),
  ADD COLUMN IF NOT EXISTS analysis_state TEXT NOT NULL DEFAULT 'analyzed'
    CHECK (analysis_state IN ('pending', 'analyzing', 'analyzed', 'failed')),
  ADD COLUMN IF NOT EXISTS analysis_error TEXT;

COMMENT ON COLUMN campaign_plans.source IS
  'Plan provenance: blot_authored = built through chat pipeline; meta_inferred = generated retroactively from an imported Meta campaign.';
COMMENT ON COLUMN campaign_plans.analysis_state IS
  'Retrofit analysis lifecycle: pending (queued) -> analyzing (running) -> analyzed (done) | failed.';
COMMENT ON COLUMN campaign_plans.analysis_error IS
  'Error message captured when analysis_state = failed; cleared on retry.';

CREATE INDEX IF NOT EXISTS idx_campaign_plans_source_state
  ON campaign_plans(source, analysis_state);
