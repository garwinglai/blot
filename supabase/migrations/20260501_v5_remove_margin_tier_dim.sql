-- ============================================================
-- v5 dimension cleanup — remove margin_tier from platform_benchmarks
--
-- Source: BLOT-V5-ARCHITECTURE.md (post-2026-05-01 audit). The Phase A migration
-- (20260429_v5_platform_benchmarks_funnel_rates) added margin_tier as a bucket
-- dimension on the assumption that "more dimensions = better matching." The
-- 2026 funnel-benchmarks research (.claude/research/2026-meta-funnel-benchmarks.md)
-- established that **none** of the metrics this table aggregates depend on the
-- seller's margin: CPM/CTR/CVR/LPV/ATC/Purchase rates are buyer-behavior + Meta
-- delivery driven. Margin is a decision-input, not a benchmark dimension.
--
-- Including margin_tier in the bucket key pointlessly partitions the data
-- (3-way split per industry × other-dims) which shrinks L3 sample sizes and
-- causes more plans to fall through to lower-confidence waterfall layers.
--
-- Changes (idempotent, defensive):
--   1. Drop the v5 unique constraint that includes margin_tier.
--   2. Recreate it without margin_tier (10 columns instead of 11).
--   3. Drop the margin_tier column.
--
-- Existing rows: pre-existing margin_tier values are silently merged into
-- per-tier-blind buckets. The aggregator's idempotent upsert (re-run the same
-- period) re-aggregates the merged buckets correctly on its next cycle.
--
-- Rollback: re-add the column with `ALTER TABLE platform_benchmarks ADD COLUMN
-- margin_tier TEXT` and recreate the 11-col constraint. Data lost = which tier
-- each previously-aggregated row belonged to (recoverable by re-running the
-- aggregator against historical campaign_metrics_daily).
-- ============================================================

-- 1. Drop the v5 unique constraint that includes margin_tier.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'platform_benchmarks_v5_bucket_key'
  ) THEN
    ALTER TABLE platform_benchmarks DROP CONSTRAINT platform_benchmarks_v5_bucket_key;
  END IF;
END $$;

-- 2. Recreate the unique constraint without margin_tier (10 columns).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'platform_benchmarks_v5_bucket_key'
  ) THEN
    ALTER TABLE platform_benchmarks
      ADD CONSTRAINT platform_benchmarks_v5_bucket_key
      UNIQUE (ad_platform, industry, product_type,
              aov_bracket, daily_budget_bracket, objective,
              optimization_event, geo_region,
              audience_role, period);
  END IF;
END $$;

-- 3. Drop the margin_tier column.
ALTER TABLE platform_benchmarks DROP COLUMN IF EXISTS margin_tier;
