-- ============================================================
-- campaign_thresholds — versioned threshold storage per campaign.
--
-- Why: thresholds are personalized per-campaign via the threshold
-- generation cascade (learnings → cache → LLM → research). Each
-- intervention moment may regenerate them with new data /
-- accumulated learnings, so we need history + lineage, not a
-- single overwriting JSONB column.
--
-- Pattern: at any time, exactly one row per plan_id has
-- is_current = true. Regeneration creates a new row with
-- parent_threshold_id pointing to the predecessor, sets the
-- previous row's is_current to false, marks itself true. This
-- gives:
--   - History queryable: walk parent chain to see evolution
--   - ad_outcomes can reference specific threshold version via
--     threshold_set_id FK (immutable record of what was active
--     when a verdict fired)
--   - Audit trail of who/what/why generated each set
--
-- Storage: thresholds JSONB. Shape mirrors funnelEstimator
-- output — each trigger has { low, mid, high, confidence,
-- sources, reasoning }. Confidence tier maps to surfacing:
-- below low = silent; mid-to-high = actionable (≥90% confidence).
--
-- Bucket: canonicalBucketForOutcomes() — separate from
-- funnelEstimator's bucket. See bucketing.js.
-- ============================================================

CREATE TABLE campaign_thresholds (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id             UUID NOT NULL REFERENCES campaign_plans(id) ON DELETE CASCADE,
  user_id             UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  -- Canonical bucket from canonicalBucketForOutcomes().
  bucket_key          TEXT NOT NULL,

  generated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Which tier of the cascade produced this set
  generated_by        TEXT NOT NULL CHECK (generated_by IN
                        ('llm','learnings','cache','research','fallback')),

  -- LLM-reported confidence (0-1). Null when generated from
  -- cache / learnings.
  llm_confidence      NUMERIC,

  -- Why these specific ranges — for audit + user-facing
  -- explanation when an intervention fires.
  llm_reasoning       TEXT,

  -- The actual thresholds object. Shape (per trigger):
  -- {
  --   fatigue_frequency: {
  --     low: 3.5, mid: 4.0, high: 4.5,
  --     confidence: 'moderate',
  --     sources: [{ name, year, note }],
  --     reasoning: '...'
  --   },
  --   kill_spend_multiplier: { ... },
  --   scale_roas_floor: { ... },
  --   ... per trigger
  -- }
  thresholds          JSONB NOT NULL,

  -- Lineage: which threshold set this one replaced. Null for
  -- the original at plan approval.
  parent_threshold_id UUID REFERENCES campaign_thresholds(id) ON DELETE SET NULL,

  -- Exactly one is_current = true per plan_id (enforced via
  -- partial unique index below).
  is_current          BOOLEAN NOT NULL DEFAULT true,

  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Partial unique index: at most one current threshold set per plan.
-- Regeneration flow: update old row SET is_current=false; insert
-- new with is_current=true. The constraint guarantees consistency.
CREATE UNIQUE INDEX idx_campaign_thresholds_current
  ON campaign_thresholds(plan_id)
  WHERE is_current = true;

-- Bucket lookups for learnings tier queries ("what thresholds
-- have we generated for similar campaigns?").
CREATE INDEX idx_campaign_thresholds_bucket
  ON campaign_thresholds(bucket_key, generated_at DESC);

-- Walk lineage queries.
CREATE INDEX idx_campaign_thresholds_parent
  ON campaign_thresholds(parent_threshold_id)
  WHERE parent_threshold_id IS NOT NULL;

CREATE INDEX idx_campaign_thresholds_user
  ON campaign_thresholds(user_id);

ALTER TABLE campaign_thresholds ENABLE ROW LEVEL SECURITY;

CREATE POLICY "campaign_thresholds_select_own"
  ON campaign_thresholds FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "campaign_thresholds_insert_own"
  ON campaign_thresholds FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "campaign_thresholds_update_own"
  ON campaign_thresholds FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "campaign_thresholds_delete_own"
  ON campaign_thresholds FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "campaign_thresholds_service_insert"
  ON campaign_thresholds FOR INSERT
  TO service_role
  WITH CHECK (true);

CREATE POLICY "campaign_thresholds_service_update"
  ON campaign_thresholds FOR UPDATE
  TO service_role
  USING (true);

COMMENT ON TABLE campaign_thresholds IS
  'Versioned threshold storage per campaign. Partial unique index ensures exactly one is_current per plan. Regeneration creates new row with parent_threshold_id lineage. ad_outcomes.threshold_set_id references a specific version for audit.';

COMMENT ON COLUMN campaign_thresholds.bucket_key IS
  'sha256 hex of canonicalBucketForOutcomes() — different from funnelEstimator bucket (see src/lib/ai/agents/strategist/bucketing.js).';

COMMENT ON COLUMN campaign_thresholds.generated_by IS
  'Which cascade tier produced this set: llm | learnings | cache | research | fallback. Used for analytics ("how often does the learnings tier fire?") and audit.';

COMMENT ON COLUMN campaign_thresholds.is_current IS
  'Exactly one row per plan_id has this set to true (enforced by partial unique index). Marks the live threshold set the analyzer reads at runtime.';
