-- ============================================================
-- business_economics — split unit economics out of business_profiles
--
-- Why: business_profiles became a kitchen-sink table mixing identity,
-- location, analytics caches, and economics. Economics needs richer
-- typed fields (AOV source/sample, target/break-even CPA, contribution
-- margin, return rate, LTV) that don't fit alongside identity columns,
-- and the reading code paths (intake, viability, plan generation,
-- benchmarks) deserve a single dedicated source of truth.
--
-- This migration:
--   1. Creates business_economics (1:1 with business_profiles via FK).
--   2. Adds the new economic fields the v5 plan requires.
--   3. Drops the seven economics columns from business_profiles.
--      No backdating — MVP, no production data to preserve.
--
-- Identity / location / analytics fields stay on business_profiles:
--   business_name, industry, business_description, target_audience,
--   source_url, business_address_*, traffic_overview, traffic_sources,
--   traffic_fetched_at, industry_benchmarks, shopify_product_count.
-- ============================================================

CREATE TABLE business_economics (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL UNIQUE REFERENCES business_profiles(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  -- AOV (average order value) — sourced via cascade:
  --   past Meta action_values > Shopify Meta-attributed > Shopify all > industry prior
  aov_cents INTEGER,
  aov_cents_override INTEGER,
  aov_source TEXT,
  aov_sample_size INTEGER,
  aov_window_days INTEGER,
  aov_last_synced_at TIMESTAMPTZ,

  -- Revenue snapshot (Shopify pull)
  monthly_revenue_cents INTEGER,
  monthly_order_count INTEGER,
  revenue_currency TEXT DEFAULT 'USD',
  revenue_fetched_at TIMESTAMPTZ,

  -- Margin
  profit_margin_percent NUMERIC(5,2),
  contribution_margin_percent NUMERIC(5,2),
  margin_source TEXT,

  -- Targets / break-even (computed inputs for ROAS + CPA math)
  break_even_cpa_cents INTEGER,
  break_even_roas NUMERIC(6,2),
  target_cpa_cents INTEGER,
  target_roas NUMERIC(6,2),

  -- Cost layers
  shipping_cost_cents INTEGER,
  payment_processing_fee_pct NUMERIC(5,2),
  return_rate_pct NUMERIC(5,2),

  -- Lifetime value
  ltv_cents INTEGER,
  repeat_purchase_rate_pct NUMERIC(5,2),

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_business_economics_user_id ON business_economics(user_id);

-- Auto-update updated_at on row change
CREATE OR REPLACE FUNCTION business_economics_set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER business_economics_updated_at
  BEFORE UPDATE ON business_economics
  FOR EACH ROW
  EXECUTE FUNCTION business_economics_set_updated_at();

-- RLS — owner-only access, mirrors business_profiles
ALTER TABLE business_economics ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own economics"
  ON business_economics FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own economics"
  ON business_economics FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own economics"
  ON business_economics FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own economics"
  ON business_economics FOR DELETE
  USING (auth.uid() = user_id);

-- ============================================================
-- Drop economics columns from business_profiles (no backdating)
-- ============================================================
ALTER TABLE business_profiles
  DROP COLUMN IF EXISTS aov_cents,
  DROP COLUMN IF EXISTS aov_cents_override,
  DROP COLUMN IF EXISTS profit_margin_percent,
  DROP COLUMN IF EXISTS monthly_revenue_cents,
  DROP COLUMN IF EXISTS monthly_order_count,
  DROP COLUMN IF EXISTS revenue_currency,
  DROP COLUMN IF EXISTS revenue_fetched_at;
