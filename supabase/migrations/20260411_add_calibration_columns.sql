-- Phase 0: Foundation columns for calibrated metrics + learning signals.
-- These columns are added empty and unused in Phase 0. Phase 1+ will write
-- and read from them. Adding them now lets later phases ship without
-- branching the migration story.

-- Per-product calibrated metrics — populated from past Meta campaigns
-- featuring this specific product. Read by prefillPlanFields in Phase 3
-- to personalize projections. Schema (when populated):
-- {
--   meta_cpm_cents, meta_ctr_pct, meta_cvr_pct, meta_aov_cents,
--   campaign_count, total_spend_cents,
--   source: "past_campaigns" | "measured",
--   last_updated_at,
--   campaign_ids_included: []
-- }
ALTER TABLE products ADD COLUMN IF NOT EXISTS calibrated_metrics JSONB;
COMMENT ON COLUMN products.calibrated_metrics IS
  'Per-product Meta-attributed metrics from past campaigns. Used as priors for future plan projections.';

-- Brand-level calibrated metrics — cross-product aggregate. Used as
-- fallback when the selected product has no past campaigns of its own.
-- Same shape as products.calibrated_metrics.
ALTER TABLE branding ADD COLUMN IF NOT EXISTS calibrated_metrics JSONB;
COMMENT ON COLUMN branding.calibrated_metrics IS
  'Cross-product aggregate of Meta-attributed metrics from past campaigns. Fallback when a specific product has no calibration data.';

-- Brand-level learning signals — populated by post-campaign review later.
-- Read by plan generation prompt even when empty so the read path is
-- wired from day one. Schema (when populated):
-- {
--   winning_angles: [],
--   losing_angles: [],
--   winning_audiences: [],
--   losing_audiences: [],
--   notes: []
-- }
ALTER TABLE branding ADD COLUMN IF NOT EXISTS learning_signals JSONB DEFAULT '{}'::jsonb;
COMMENT ON COLUMN branding.learning_signals IS
  'Tagged learnings from completed campaigns: winning/losing creative angles, audiences, and notes. Populated by post-test review.';
