-- Add product_url column to store the Shopify product page URL
ALTER TABLE products ADD COLUMN IF NOT EXISTS product_url TEXT;
