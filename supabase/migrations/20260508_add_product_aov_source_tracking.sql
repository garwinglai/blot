-- Add source tracking for products.aov_cents.
--
-- Now that the strategist's per-product break-even math depends on
-- products.aov_cents, we need to know WHERE that value came from:
--
--   'shopify_basket' — auto-computed from Shopify order history (full basket
--                      total when this product converts; bundle-aware). The
--                      pricing card shows this as "From your Shopify baskets,
--                      based on N orders" so the user knows it's data-backed.
--
--   'user_manual'    — user typed it on the pricing card. Beats Shopify
--                      auto-pop because the user knows their cart math better
--                      than we do (e.g. they know an upcoming bundle promo
--                      will shift baskets).
--
--   NULL             — never computed; resolver falls back to product.price_cents.
--
-- aov_last_computed_at lets the Shopify sync skip rows it already updated
-- recently (idempotent reruns) and gives the pricing card a "synced 2 days
-- ago" timestamp.
--
-- Promotion rule the sync respects: never overwrite 'user_manual' with
-- 'shopify_basket' — once the user explicitly types a value, that's the
-- source of truth. The user can clear it back to NULL by leaving the field
-- blank on the pricing card.

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS aov_source TEXT,
  ADD COLUMN IF NOT EXISTS aov_last_computed_at TIMESTAMPTZ;

COMMENT ON COLUMN products.aov_source IS
  'Source of products.aov_cents value. Values: shopify_basket | user_manual | NULL.';
COMMENT ON COLUMN products.aov_last_computed_at IS
  'When aov_cents was last set (auto by Shopify sync, or manual by user). NULL when aov_cents is NULL.';
