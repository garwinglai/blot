-- Add margin_percent column to products table
ALTER TABLE products ADD COLUMN IF NOT EXISTS margin_percent INTEGER DEFAULT 0;
