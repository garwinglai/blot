-- Add sort_order for image ordering within a product (0 = default image)
ALTER TABLE assets ADD COLUMN IF NOT EXISTS sort_order INTEGER DEFAULT 0;

-- Index for efficient ordered product-image lookups
CREATE INDEX IF NOT EXISTS idx_assets_product_sort
  ON assets(product_id, sort_order) WHERE product_id IS NOT NULL;

-- Backfill: link orphaned assets to their products via source_url match
UPDATE assets a
SET product_id = p.id
FROM products p
WHERE a.product_id IS NULL
  AND a.source_url IS NOT NULL
  AND a.source_url = p.image_url
  AND a.user_id = p.user_id;

-- Set sort_order = 0 for the asset that matches the product's current default image
UPDATE assets a
SET sort_order = 0
FROM products p
WHERE a.product_id = p.id
  AND a.source_url = p.image_url;

-- Drop the denormalized column — linked assets are now the single source of truth
ALTER TABLE products DROP COLUMN IF EXISTS image_url;
