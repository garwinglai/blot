-- ============================================================
-- ad_outcomes — per-ad verdict + metrics + thresholds at the
--               moment an intervention fires.
--
-- Why: product_learnings (existing) is per-campaign rollup — too
-- coarse for threshold calibration, asset performance tracking,
-- and learnings-tier queries by canonical bucket.
--
-- This table captures the granular snapshot each time the
-- analyzer fires a trigger on a specific ad. Sits BELOW
-- product_learnings (which aggregates at campaign end via
-- writeProductLearnings.js).
--
-- Use cases:
--   - threshold-cascade learnings tier: empirical ranges per
--     canonical bucket ("at what frequency did fatigue actually
--     fire across past luxury-skincare campaigns?")
--   - asset performance: "this bg-removed product shot has won
--     in N ads"
--   - calibration eval: "was 90% confidence actually right?"
--
-- CRITICAL: write from day 1 even though the learnings tier is
-- dormant for months — without day-1 capture we forfeit
-- compounding learning data.
--
-- Access: writes via writeAdOutcome.js service (admin client or
-- user-scoped). Reads via user-scoped client for own data,
-- service role for cross-user aggregation.
-- ============================================================

CREATE TABLE ad_outcomes (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ad_id                UUID REFERENCES generated_ads(id) ON DELETE CASCADE,
  campaign_id          TEXT,                       -- Meta campaign ID (NOT the campaigns.id UUID)
  plan_id              UUID REFERENCES campaign_plans(id) ON DELETE CASCADE,
  user_id              UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  -- Canonical bucket from canonicalBucketForOutcomes() — used for
  -- learnings-tier lookups by similar campaigns.
  bucket_key           TEXT NOT NULL,

  -- Verdict on the ad at the moment the intervention fired.
  -- still_running = ad is fine, but we recorded a checkpoint
  -- fading = was a winner, now declining
  verdict              TEXT CHECK (verdict IN ('scaled','killed','inconclusive','still_running','fading')),
  verdict_at           TIMESTAMPTZ,

  -- Which 9-pass trigger fired
  -- ('fatigue','spend_kill','time_floor','consolidation_signal','hook_failure',...)
  trigger_fired        TEXT,

  -- Full snapshot of metrics that were live when the trigger fired.
  -- { frequency, ctr, hook_rate, cpa_cents, roas, spend_cents,
  --   conversions, days_running, cpm_cents, ... }
  metrics_at_verdict   JSONB,

  -- Snapshot of the thresholds active at verdict time. Stored
  -- inline for audit. Also referenced by FK below for normalized lookup.
  threshold_at_verdict JSONB,

  -- Pointer to the specific campaign_thresholds row that was
  -- 'is_current' when this verdict fired. SET NULL on delete so
  -- ad_outcomes don't cascade away if thresholds get rotated.
  threshold_set_id     UUID REFERENCES campaign_thresholds(id) ON DELETE SET NULL,

  -- HITL — what did the user do with this recommendation?
  user_approved        BOOLEAN,
  user_modified        JSONB,              -- shape varies by intervention type

  -- Filled in by a follow-up pass after the intervention runs.
  -- { days_followed_up, follow_up_metrics, intervention_worked }
  outcome_observed     JSONB,

  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Bucket aggregation for learnings tier queries.
CREATE INDEX idx_ad_outcomes_bucket ON ad_outcomes(bucket_key, verdict);

-- Per-campaign lookup (e.g., "all outcomes for this campaign").
CREATE INDEX idx_ad_outcomes_campaign ON ad_outcomes(campaign_id);

-- Plan lookup (e.g., assembleCampaignContext pulls recent outcomes).
CREATE INDEX idx_ad_outcomes_plan ON ad_outcomes(plan_id, verdict_at DESC);

-- User-scope queries (RLS already filters; index helps cardinality).
CREATE INDEX idx_ad_outcomes_user ON ad_outcomes(user_id);

ALTER TABLE ad_outcomes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "ad_outcomes_select_own"
  ON ad_outcomes FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "ad_outcomes_insert_own"
  ON ad_outcomes FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "ad_outcomes_update_own"
  ON ad_outcomes FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "ad_outcomes_delete_own"
  ON ad_outcomes FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "ad_outcomes_service_insert"
  ON ad_outcomes FOR INSERT
  TO service_role
  WITH CHECK (true);

CREATE POLICY "ad_outcomes_service_update"
  ON ad_outcomes FOR UPDATE
  TO service_role
  USING (true);

COMMENT ON TABLE ad_outcomes IS
  'Per-ad verdict + metrics + thresholds snapshot at intervention time. Source of truth for threshold calibration, asset performance, and learnings-tier queries. Aggregated upward into product_learnings at campaign end.';

COMMENT ON COLUMN ad_outcomes.bucket_key IS
  'sha256 hex of canonicalBucketForOutcomes() — different bucket from funnelEstimator (see src/lib/ai/agents/strategist/bucketing.js).';

COMMENT ON COLUMN ad_outcomes.threshold_at_verdict IS
  'Inline JSONB snapshot. threshold_set_id FK provides normalized lookup; this column ensures audit trail survives if the threshold row is deleted.';

COMMENT ON COLUMN ad_outcomes.threshold_set_id IS
  'Pointer to the campaign_thresholds row that was is_current=true when this verdict fired.';
