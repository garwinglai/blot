-- Rename shopify_products → products (not all users have Shopify)
-- The shopify_product_id column is kept for Shopify-linked products.

ALTER TABLE shopify_products RENAME TO products;

-- Rename index
ALTER INDEX idx_shopify_products_user RENAME TO idx_products_user;

-- RLS policies auto-follow the table rename (no action needed).
