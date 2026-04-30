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
-- Changes (idempotent, defensive):
--   1. Drop NOT NULL on business_type IF the column still exists.
--      In some environments the column has already been dropped out of
--      band; this migration tolerates either state. Where the column is
--      present, it stays for v4 backward compat and is scheduled for
--      removal in v5.1.
--   2. Drop ANY pre-existing unique constraint on platform_benchmarks
--      whose bucket-shape includes ad_platform/industry/period (covers
--      the original 10-col constraint with business_type plus any
--      intermediate variants).
--   3. Add a new 11-column unique constraint reflecting the actual
--      bucket key the aggregator + read path use:
--        ad_platform, industry, product_type, aov_bracket,
--        daily_budget_bracket, objective, optimization_event,
--        geo_region, audience_role, margin_tier, period
--
-- Existing rows survive trivially:
--   - business_type NOT NULL → NULL allowed where applicable.
--   - Unique drop + new unique: legacy rows have NULL audience_role
--     and NULL margin_tier; new constraint treats NULLs as distinct
--     per Postgres semantics, which matches Phase E read-path
--     behavior (".eq('audience_role', X)" only fires when caller
--     supplies the dim).
-- ============================================================

-- 1. Drop NOT NULL on business_type — only if the column still exists.
--    Some environments (e.g. production reset before this migration ran)
--    may already have dropped the column; the v5.1 schedule is then
--    effectively early. Either way, after this block business_type is
--    not a NOT NULL blocker for inserts.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'platform_benchmarks' AND column_name = 'business_type'
  ) THEN
    EXECUTE 'ALTER TABLE platform_benchmarks ALTER COLUMN business_type DROP NOT NULL';
    EXECUTE $cmt$COMMENT ON COLUMN platform_benchmarks.business_type IS 'DEPRECATED 2026-04-30 (Phase E). Kept for backward compat; never read by application code. Removal scheduled for v5.1.'$cmt$;
  END IF;
END $$;

-- 2. Drop ANY pre-existing unique constraint on platform_benchmarks whose
--    column set intersects the bucket-key shape (covers both the original
--    10-column constraint that included business_type and any intermediate
--    9- or 10-column variant that may have been created out of band).
--    The new 11-column constraint below is the only one we want left after
--    this migration.
DO $$
DECLARE
  con_record RECORD;
BEGIN
  FOR con_record IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    WHERE rel.relname = 'platform_benchmarks'
      AND con.contype = 'u'
      AND con.conname <> 'platform_benchmarks_v5_bucket_key'
      AND EXISTS (
        SELECT 1 FROM unnest(con.conkey) AS k(attnum)
        JOIN pg_attribute a ON a.attrelid = rel.oid AND a.attnum = k.attnum
        WHERE a.attname IN ('ad_platform', 'industry', 'period')
      )
  LOOP
    EXECUTE format('ALTER TABLE platform_benchmarks DROP CONSTRAINT %I', con_record.conname);
  END LOOP;
END $$;

-- 3. Add the new 11-column unique constraint matching the Phase E
--    aggregator's onConflict key. Safe re-run via NOT EXISTS guard.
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
