-- ============================================================
-- products.description — the merchant's own product description.
--
-- Why: creative-phase copy generation had NO product-level grounding.
-- The products table stored only title/price/margin, so the ad
-- generator's only signal for what a product IS was its title. With
-- no description and category-matching few-shot examples in the
-- prompt, the model reproduced the example's subject (e.g. wrote
-- "pee pad" copy for a whisker-keepsake jar). This column captures
-- the Shopify product `description` (plain text) so angle proposals
-- and ad copy are grounded in the actual product.
--
-- Populated by:
--   1. Onboarding product select (select-products route)
--   2. Image import (import-images route)
--   3. Catalog refresh on platform load (syncProductCatalog)
-- ============================================================

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS description TEXT;

COMMENT ON COLUMN products.description IS
  'Merchant-authored product description (plain text from Shopify product.description, truncated). Primary product grounding for creative-phase angle + copy generation.';
