-- Daily Shopify order snapshots
CREATE TABLE shopify_orders_daily (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  order_count INTEGER DEFAULT 0,
  revenue_cents INTEGER DEFAULT 0,
  aov_cents INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, date)
);

CREATE INDEX idx_sod_user_date ON shopify_orders_daily(user_id, date DESC);

ALTER TABLE shopify_orders_daily ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own orders" ON shopify_orders_daily FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own orders" ON shopify_orders_daily FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own orders" ON shopify_orders_daily FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own orders" ON shopify_orders_daily FOR DELETE USING (auth.uid() = user_id);
CREATE POLICY "Service can insert orders" ON shopify_orders_daily FOR INSERT WITH CHECK (true);
CREATE POLICY "Service can update orders" ON shopify_orders_daily FOR UPDATE USING (true);
