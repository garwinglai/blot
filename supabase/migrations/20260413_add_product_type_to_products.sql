-- Add product_type column to products table for benchmark keying.
-- Values: physical_product, digital_product, service, subscription
-- Nullable — user can set it manually via ProductRow dropdown.
ALTER TABLE products ADD COLUMN IF NOT EXISTS product_type TEXT;
