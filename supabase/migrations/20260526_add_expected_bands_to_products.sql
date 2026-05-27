-- ============================================================
-- products.expected_bands — Path C: bands cached per product.
--
-- Why: bands are a property of (product, industry, AOV bracket,
-- objective, creative_mix) — not of any specific plan. Caching
-- them on the product lets plan generation stay SYNC and stops
-- triggering an LLM call on every plan request.
--
-- Refresh triggers:
--   1. Product setup / save (initial fill)
--   2. Background cron (90-day TTL)
--   3. Manual refresh (API endpoint / user button)
--   4. Lazy fallback at plan time if cache is empty
--
-- Shape of expected_bands JSONB: array of ExpectedBand entries
-- (see src/lib/ads/plan/planDataSchema.js). 13 base bands here;
-- plan composition synthesizes impression + margin_adjusted_roas
-- from these + plan-specific inputs (budget, duration, margin).
--
-- bands_dimensions captures the inputs used at resolution time so
-- the refresh service can detect drift (e.g. industry changed →
-- bands stale even if within TTL).
-- ============================================================

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS expected_bands JSONB,
  ADD COLUMN IF NOT EXISTS bands_computed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS bands_dimensions JSONB;

-- Lookup stale products for the background refresh cron.
CREATE INDEX IF NOT EXISTS idx_products_bands_computed_at
  ON products (bands_computed_at)
  WHERE bands_computed_at IS NOT NULL;

COMMENT ON COLUMN products.expected_bands IS
  'Cached resolved bands for this product (Path C). Array of ExpectedBand entries. Plan composition reads this; no async I/O at plan time. Refreshed by refreshProductBands service.';

COMMENT ON COLUMN products.bands_computed_at IS
  'When expected_bands was last refreshed. 90-day TTL — background cron refreshes stale rows.';

COMMENT ON COLUMN products.bands_dimensions IS
  'Snapshot of input dimensions (industry, product_type, aov_bracket, objective, creative_mix) used when bands were resolved. Used to detect drift when product attributes change.';
