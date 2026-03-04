-- Foundation: Product pricing + profit margin columns
--
-- price_cents: Per-product price stored as integer cents (e.g., 1999 = $19.99)
-- profit_margin_percent: Business-level average margin as percentage (e.g., 40.00 = 40%)

ALTER TABLE assets ADD COLUMN IF NOT EXISTS price_cents INTEGER;

ALTER TABLE business_profiles ADD COLUMN IF NOT EXISTS profit_margin_percent NUMERIC(5,2);
