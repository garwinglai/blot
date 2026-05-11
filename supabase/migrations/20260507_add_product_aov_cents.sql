-- Add per-product AOV column to capture bundle / cross-sell behavior.
--
-- price_cents alone is the list price for ONE unit, which is right for
-- single-product campaigns where buyers purchase one unit. But many products
-- are bought as part of a larger basket — e.g. a $37 pee-pad bag that
-- typically converts as part of a $77 multi-pack-plus-accessories order.
-- For those, the strategist's break-even math should use the average order
-- value when this product converts, not just its standalone price.
--
-- New cascade in resolvers (Path C strategist):
--   user override (per-plan) → product.aov_cents (when set, captures cart
--   behavior) → product.price_cents (single-unit fallback) → brand_kit AOV
--   (account-level fallback) → null (HARD gap, ask user)
--
-- aov_cents is nullable; populated by Shopify order-history math when
-- available, or manual user entry on the product_pricing card. When null,
-- the strategist falls back to price_cents (conservative single-unit value).

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS aov_cents INTEGER;

COMMENT ON COLUMN products.aov_cents IS
  'Average order value when this product converts (captures bundle / cross-sell). NULL = use price_cents as conservative fallback.';
