-- ============================================================
-- v5 Phase A — platform_benchmarks: per-stage rates + audience/margin dims
--
-- Source: BLOT-V5-ARCHITECTURE.md §6 (waterfall), §7 (per-stage bands), §19.
-- Phase: A (database substrate, no behavior change).
--
-- Adds:
--  - audience_role  : prospecting | retention | all (NULL = legacy row, treat as 'all')
--  - margin_tier    : HIGH (>=50%) | MID (25-50%) | LOW (<25%) | NULL
--  - 9 funnel-stage rate columns: median/p25/p75 for
--      lpv_rate_pct, atc_per_lpv_pct, purchase_per_atc_pct
--
-- No CHECK on audience_role / margin_tier in Phase A — existing rows have
-- NULL. CHECK constraint can be added in v5.1 once Phase E backfills clean
-- values. Existing CPA/CTR/CPM/etc. columns added by 20260427_expand_benchmark_metrics
-- stay untouched.
-- ============================================================

ALTER TABLE platform_benchmarks
  -- Bucket dimensions
  ADD COLUMN IF NOT EXISTS audience_role TEXT,
  ADD COLUMN IF NOT EXISTS margin_tier   TEXT,

  -- Stage 1: LPV rate (LPV / outbound_click)
  ADD COLUMN IF NOT EXISTS median_lpv_rate_pct NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p25_lpv_rate_pct    NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p75_lpv_rate_pct    NUMERIC(5,2),

  -- Stage 2: ATC per LPV
  ADD COLUMN IF NOT EXISTS median_atc_per_lpv_pct NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p25_atc_per_lpv_pct    NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p75_atc_per_lpv_pct    NUMERIC(5,2),

  -- Stage 3: Purchase per ATC
  ADD COLUMN IF NOT EXISTS median_purchase_per_atc_pct NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p25_purchase_per_atc_pct    NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS p75_purchase_per_atc_pct    NUMERIC(5,2);

COMMENT ON COLUMN platform_benchmarks.audience_role IS 'v5: prospecting | retention | all. NULL = legacy row, treat as ''all''. See BLOT-V5-ARCHITECTURE.md §7.';
COMMENT ON COLUMN platform_benchmarks.margin_tier   IS 'v5: HIGH (>=50%) | MID (25-50%) | LOW (<25%) | NULL = unspecified. See BLOT-V5-ARCHITECTURE.md §7.';
COMMENT ON COLUMN platform_benchmarks.median_lpv_rate_pct          IS 'v5: median LPV / outbound_click rate. See BLOT-V5-ARCHITECTURE.md §7.';
COMMENT ON COLUMN platform_benchmarks.median_atc_per_lpv_pct       IS 'v5: median ATC / LPV rate. See BLOT-V5-ARCHITECTURE.md §7.';
COMMENT ON COLUMN platform_benchmarks.median_purchase_per_atc_pct  IS 'v5: median Purchase / ATC rate. See BLOT-V5-ARCHITECTURE.md §7.';
