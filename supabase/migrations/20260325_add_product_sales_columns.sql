-- Add per-product sales tracking columns to shopify_products
ALTER TABLE shopify_products
  ADD COLUMN IF NOT EXISTS units_sold_30d INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS revenue_30d_cents INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_sale_at TIMESTAMPTZ;
