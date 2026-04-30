-- ============================================================
-- Expand benchmark coverage to all objectives + percentile spread
--
-- Gaps found:
--  1. campaign_metrics_daily collapses leads + purchases into a single
--     `conversions` count, so we can't compute CPL vs CPP separately at
--     aggregation time.
--  2. platform_benchmarks only stores median CPM/CTR/CVR/CPA/ROAS — no CPC
--     (needed for Traffic), no CPL (needed for Leads), no CPP (needed for
--     Conversions), and no p25/p75 spread except on CPM.
--  3. Frequency is captured in source but never aggregated — needed for
--     Awareness benchmarks.
--
-- This migration adds:
--  - Granular action counts on campaign_metrics_daily so the aggregator can
--    compute per-objective cost metrics from history.
--  - Per-objective cost columns on platform_benchmarks (CPC, CPL, CPP).
--  - Percentile spread (p25/p75) on every metric for confidence intervals.
--  - Frequency aggregates for Awareness.
-- ============================================================

-- 1. campaign_metrics_daily: granular action counts
ALTER TABLE campaign_metrics_daily
  ADD COLUMN IF NOT EXISTS link_clicks INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS landing_page_views INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS add_to_carts INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS initiate_checkouts INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS purchases INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS leads INTEGER DEFAULT 0;

-- 2. platform_benchmarks: per-objective cost metrics + percentile spread
ALTER TABLE platform_benchmarks
  -- Cost-per-click (Traffic objective primarily, useful for all)
  ADD COLUMN IF NOT EXISTS median_cpc_cents INTEGER,
  ADD COLUMN IF NOT EXISTS p25_cpc_cents INTEGER,
  ADD COLUMN IF NOT EXISTS p75_cpc_cents INTEGER,

  -- Cost-per-lead (Leads objective)
  ADD COLUMN IF NOT EXISTS median_cpl_cents INTEGER,
  ADD COLUMN IF NOT EXISTS p25_cpl_cents INTEGER,
  ADD COLUMN IF NOT EXISTS p75_cpl_cents INTEGER,

  -- Cost-per-purchase (Conversions/Sales objective)
  ADD COLUMN IF NOT EXISTS median_cpp_cents INTEGER,
  ADD COLUMN IF NOT EXISTS p25_cpp_cents INTEGER,
  ADD COLUMN IF NOT EXISTS p75_cpp_cents INTEGER,

  -- Spread for existing medians (we already have CPM spread, fill in the rest)
  ADD COLUMN IF NOT EXISTS p25_ctr_pct NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p75_ctr_pct NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p25_cvr_pct NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p75_cvr_pct NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p25_cpa_cents INTEGER,
  ADD COLUMN IF NOT EXISTS p75_cpa_cents INTEGER,
  ADD COLUMN IF NOT EXISTS p25_roas NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p75_roas NUMERIC(5,2),

  -- Frequency (Awareness objective primarily)
  ADD COLUMN IF NOT EXISTS median_frequency NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p25_frequency NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p75_frequency NUMERIC(5,2);

-- 3. Comments for clarity (Postgres COMMENT ON, idempotent)
COMMENT ON COLUMN campaign_metrics_daily.purchases IS 'PURCHASE + OMNI_PURCHASE actions; used for SALES objective benchmarks';
COMMENT ON COLUMN campaign_metrics_daily.leads IS 'LEAD action; used for LEADS objective benchmarks';
COMMENT ON COLUMN platform_benchmarks.median_cpa_cents IS 'Generic cost-per-result (purchases + leads). Backwards-compat; new code prefers median_cpp_cents or median_cpl_cents per objective.';
COMMENT ON COLUMN platform_benchmarks.median_cpc_cents IS 'Cost per link click. Populated for all buckets where clicks data exists.';
COMMENT ON COLUMN platform_benchmarks.median_cpl_cents IS 'Cost per lead. Populated for buckets where objective = LEADS.';
COMMENT ON COLUMN platform_benchmarks.median_cpp_cents IS 'Cost per purchase. Populated for buckets where objective = SALES.';
