-- Phase 2: Schema Migrations + Cross-Platform Prep
-- Adds ad_platform columns, placement_category, and three new tables.

-- ============================================================
-- 2A. Add ad_platform to existing tables
-- NOTE: Existing unique constraints do NOT include ad_platform.
-- This is intentional — all data is Meta-only today. When a second
-- platform ships, update the unique constraints to include ad_platform.
-- ============================================================

ALTER TABLE campaign_metrics_daily
  ADD COLUMN IF NOT EXISTS ad_platform TEXT NOT NULL DEFAULT 'meta';

ALTER TABLE campaign_metrics_breakdowns
  ADD COLUMN IF NOT EXISTS ad_platform TEXT NOT NULL DEFAULT 'meta';

ALTER TABLE campaign_funnel_daily
  ADD COLUMN IF NOT EXISTS ad_platform TEXT NOT NULL DEFAULT 'meta';

ALTER TABLE campaign_health_scores
  ADD COLUMN IF NOT EXISTS ad_platform TEXT NOT NULL DEFAULT 'meta';

ALTER TABLE diagnosis_results
  ADD COLUMN IF NOT EXISTS ad_platform TEXT NOT NULL DEFAULT 'meta';

ALTER TABLE lifecycle_actions
  ADD COLUMN IF NOT EXISTS ad_platform TEXT NOT NULL DEFAULT 'meta';

-- ============================================================
-- 2B. Add placement_category to breakdowns
-- Nullable: only populated for breakdown_type = 'placement' rows.
-- ============================================================

ALTER TABLE campaign_metrics_breakdowns
  ADD COLUMN IF NOT EXISTS placement_category TEXT;

-- ============================================================
-- 2C. product_learnings — per-product insights from completed campaigns
-- ============================================================

CREATE TABLE IF NOT EXISTS product_learnings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id UUID REFERENCES products(id),
  plan_id UUID REFERENCES campaign_plans(id),
  campaign_id TEXT,
  ad_platform TEXT NOT NULL DEFAULT 'meta',

  -- Campaign context
  campaign_number INTEGER,
  daily_budget_cents INTEGER,
  duration_days INTEGER,
  objective TEXT,
  optimization_event TEXT,
  ad_set_count INTEGER,
  creative_count INTEGER,
  placement_categories TEXT[],

  -- Qualitative
  winning_angles TEXT[],
  losing_angles TEXT[],
  audience_insights JSONB,
  creative_insights JSONB,

  -- Quantitative
  actual_metrics JSONB,
  projected_metrics JSONB,
  variance JSONB,

  -- Trajectory
  cpa_change_pct NUMERIC,
  roas_change_pct NUMERIC,
  blot_assessment TEXT,
  blot_next_recommendation TEXT,

  -- Meta
  total_spend_cents INTEGER,
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE product_learnings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "product_learnings_select_own"
  ON product_learnings FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "product_learnings_insert_own"
  ON product_learnings FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "product_learnings_update_own"
  ON product_learnings FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "product_learnings_delete_own"
  ON product_learnings FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "product_learnings_service_insert"
  ON product_learnings FOR INSERT
  TO service_role
  WITH CHECK (true);

CREATE POLICY "product_learnings_service_update"
  ON product_learnings FOR UPDATE
  TO service_role
  USING (true);

-- ============================================================
-- 2D. platform_benchmarks — anonymized cross-platform benchmark data
-- No user_id. Read-only for authenticated users; service role writes.
-- ============================================================

CREATE TABLE IF NOT EXISTS platform_benchmarks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ad_platform TEXT NOT NULL,
  placement_category TEXT,
  industry TEXT NOT NULL,
  business_type TEXT NOT NULL,
  product_type TEXT NOT NULL,
  aov_bracket TEXT NOT NULL,
  daily_budget_bracket TEXT NOT NULL,
  objective TEXT NOT NULL,
  optimization_event TEXT,
  geo_region TEXT,

  campaign_count INTEGER,
  total_spend_cents BIGINT,

  median_cpm_cents INTEGER,
  p25_cpm_cents INTEGER,
  p75_cpm_cents INTEGER,
  median_ctr_pct NUMERIC(5,2),
  median_cvr_pct NUMERIC(5,2),
  median_cpa_cents INTEGER,
  median_roas NUMERIC(5,2),

  period TEXT NOT NULL,
  computed_at TIMESTAMPTZ DEFAULT now(),

  UNIQUE(ad_platform, industry, business_type, product_type,
         aov_bracket, daily_budget_bracket, objective,
         optimization_event, geo_region, period)
);

ALTER TABLE platform_benchmarks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "platform_benchmarks_read_authenticated"
  ON platform_benchmarks FOR SELECT
  TO authenticated
  USING (true);

-- ============================================================
-- 2E. plan_checkpoints — scheduled checkpoint evaluations per plan
-- ============================================================

CREATE TABLE IF NOT EXISTS plan_checkpoints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES campaign_plans(id),
  campaign_id TEXT,
  ad_platform TEXT NOT NULL DEFAULT 'meta',
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  checkpoint_day INTEGER NOT NULL,
  checkpoint_type TEXT NOT NULL,
  checkpoint_date TIMESTAMPTZ,

  projected_metrics JSONB,
  actual_metrics JSONB,
  variance JSONB,

  assessment TEXT,
  recommendation TEXT,
  reasoning JSONB,

  status TEXT DEFAULT 'pending',
  created_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE plan_checkpoints ENABLE ROW LEVEL SECURITY;

CREATE POLICY "plan_checkpoints_select_own"
  ON plan_checkpoints FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "plan_checkpoints_insert_own"
  ON plan_checkpoints FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "plan_checkpoints_update_own"
  ON plan_checkpoints FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "plan_checkpoints_delete_own"
  ON plan_checkpoints FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "plan_checkpoints_service_insert"
  ON plan_checkpoints FOR INSERT
  TO service_role
  WITH CHECK (true);

CREATE POLICY "plan_checkpoints_service_update"
  ON plan_checkpoints FOR UPDATE
  TO service_role
  USING (true);

CREATE INDEX IF NOT EXISTS idx_plan_checkpoints_lookup
  ON plan_checkpoints (user_id, plan_id, checkpoint_day);
