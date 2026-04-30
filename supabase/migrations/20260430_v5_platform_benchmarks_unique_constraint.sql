-- ============================================================
-- v5 Phase E — platform_benchmarks: align unique constraint with
-- aggregator + Phase E v5 dimensions (audience_role, margin_tier)
--
-- Source: BLOT-V5-ARCHITECTURE.md §7 (per-stage bands), Phase E spec.
-- Phase: E (read-side waterfall + aggregator extension).
--
-- Background:
--   - Original UNIQUE on platform_benchmarks (20260412) included
--     `business_type` as a 10th column.
--   - The aggregator at src/app/api/cron/aggregate-benchmarks/route.js
--     never writes `business_type` and uses a 9-column onConflict that
--     never matched the original unique. The aggregator therefore could
--     not actually upsert (Postgres rejects mismatched onConflict).
--   - Phase E adds `audience_role` and `margin_tier` as new bucket dims
--     (Phase A migration 20260429 added the columns). For Phase E
--     readers and writers to agree on a key, the unique constraint
--     must include them.
--
-- Changes (idempotent):
--   1. Drop NOT NULL on business_type (zero code reads or writes it;
--      the column stays for backward compat and is removed in v5.1
--      alongside other v5 deprecations).
--   2. Drop the original 10-column unique constraint.
--   3. Add a new 11-column unique constraint reflecting the actual
--      bucket key the aggregator + read path use:
--        ad_platform, industry, product_type, aov_bracket,
--        daily_budget_bracket, objective, optimization_event,
--        geo_region, audience_role, margin_tier, period
--
-- Existing rows survive trivially:
--   - business_type NOT NULL → NULL allowed (no row currently violates
--     a relaxation).
--   - Unique drop + new unique: legacy rows have NULL audience_role
--     and NULL margin_tier; new constraint treats NULLs as distinct
--     per Postgres semantics, which matches Phase E read-path
--     behavior (".eq('audience_role', X)" only fires when caller
--     supplies the dim).
-- ============================================================

-- 1. Drop NOT NULL on business_type
ALTER TABLE platform_benchmarks
  ALTER COLUMN business_type DROP NOT NULL;

COMMENT ON COLUMN platform_benchmarks.business_type IS
  'DEPRECATED 2026-04-30 (Phase E). Kept for backward compat; never read by application code. Removal scheduled for v5.1.';

-- 2. Drop the original 10-column unique constraint
DO $$
DECLARE
  conname_to_drop TEXT;
BEGIN
  SELECT con.conname INTO conname_to_drop
  FROM pg_constraint con
  JOIN pg_class rel ON rel.oid = con.conrelid
  WHERE rel.relname = 'platform_benchmarks'
    AND con.contype = 'u'
    AND con.conkey @> (
      SELECT array_agg(attnum)
      FROM pg_attribute
      WHERE attrelid = rel.oid
        AND attname = ANY(ARRAY['ad_platform', 'industry', 'business_type', 'product_type',
                                  'aov_bracket', 'daily_budget_bracket', 'objective',
                                  'optimization_event', 'geo_region', 'period'])
    );

  IF conname_to_drop IS NOT NULL THEN
    EXECUTE format('ALTER TABLE platform_benchmarks DROP CONSTRAINT %I', conname_to_drop);
  END IF;
END $$;

-- 3. Add the new 11-column unique constraint matching the Phase E
--    aggregator's onConflict key.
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
              audience_role, margin_tier, period);
  END IF;
END $$;
