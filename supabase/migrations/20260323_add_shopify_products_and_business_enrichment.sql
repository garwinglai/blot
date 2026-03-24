-- Shopify product catalog for break-even ROAS calculations (Phase 3)
-- and onboarding product import display

CREATE TABLE shopify_products (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  shopify_product_id TEXT NOT NULL,
  title TEXT NOT NULL,
  status TEXT,
  product_type TEXT,
  image_url TEXT,
  price_cents INTEGER,
  cost_cents INTEGER,
  currency TEXT DEFAULT 'USD',
  variants JSONB DEFAULT '[]',
  synced_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, shopify_product_id)
);

CREATE INDEX idx_shopify_products_user ON shopify_products(user_id);

ALTER TABLE shopify_products ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own products"
  ON shopify_products FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can insert own products"
  ON shopify_products FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own products"
  ON shopify_products FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own products"
  ON shopify_products FOR DELETE
  USING (auth.uid() = user_id);

-- Enrich business_profiles with revenue/traffic columns
ALTER TABLE business_profiles
  ADD COLUMN IF NOT EXISTS monthly_revenue_cents INTEGER,
  ADD COLUMN IF NOT EXISTS monthly_order_count INTEGER,
  ADD COLUMN IF NOT EXISTS aov_cents INTEGER,
  ADD COLUMN IF NOT EXISTS revenue_currency TEXT DEFAULT 'USD',
  ADD COLUMN IF NOT EXISTS revenue_fetched_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS traffic_overview JSONB,
  ADD COLUMN IF NOT EXISTS traffic_sources JSONB,
  ADD COLUMN IF NOT EXISTS traffic_fetched_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS shopify_product_count INTEGER;
