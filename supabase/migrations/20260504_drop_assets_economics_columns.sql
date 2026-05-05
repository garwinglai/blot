-- ============================================================
-- Drop vestigial economics columns from assets
--
-- Why: assets table briefly carried per-asset price_cents and
-- margin_percent for an "edit price/margin on each asset card"
-- UX that has since been replaced by the products table + the
-- business_economics rollup. The only manual editor (AssetCard)
-- is dead code; the only readers were two AOV fallback paths
-- (brand-kit/route.js, buildBrandKit.js) that now resolve from
-- business_economics.aov_cents.
--
-- Verified pre-drop:
--   - assets.margin_percent: zero readers in business logic.
--   - assets.price_cents: written by Shopify import flows but
--     consumed only by the two AOV fallbacks listed above.
-- ============================================================

ALTER TABLE assets
  DROP COLUMN IF EXISTS price_cents,
  DROP COLUMN IF EXISTS margin_percent;
