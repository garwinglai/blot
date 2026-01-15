-- Enhance Brand Kit Schema
-- Adds support for product images, business type classification, and additional brand metadata

-- ============================================
-- ASSETS TABLE UPDATES
-- ============================================

-- Add missing is_logo column (already used in code but not in schema)
ALTER TABLE assets ADD COLUMN IF NOT EXISTS is_logo BOOLEAN DEFAULT FALSE;

-- Add asset_category for image classification
-- Categories: logo, product, screenshot, hero, lifestyle, general
ALTER TABLE assets ADD COLUMN IF NOT EXISTS asset_category TEXT;

-- Add constraint for valid categories (using DO block to handle if constraint exists)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'assets_asset_category_check'
  ) THEN
    ALTER TABLE assets ADD CONSTRAINT assets_asset_category_check
      CHECK (asset_category IS NULL OR asset_category IN ('logo', 'product', 'screenshot', 'hero', 'lifestyle', 'general'));
  END IF;
END $$;

-- Add source_url for tracking where scraped images came from
ALTER TABLE assets ADD COLUMN IF NOT EXISTS source_url TEXT;

-- Add description for AI-generated captions
ALTER TABLE assets ADD COLUMN IF NOT EXISTS description TEXT;

-- Index for category filtering
CREATE INDEX IF NOT EXISTS idx_assets_category ON assets(asset_category);
CREATE INDEX IF NOT EXISTS idx_assets_is_logo ON assets(is_logo) WHERE is_logo = TRUE;

-- ============================================
-- BUSINESS_PROFILES TABLE UPDATES
-- ============================================

-- Business type classification
ALTER TABLE business_profiles ADD COLUMN IF NOT EXISTS business_type TEXT;

-- Add constraint for valid business types
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'business_profiles_business_type_check'
  ) THEN
    ALTER TABLE business_profiles ADD CONSTRAINT business_profiles_business_type_check
      CHECK (business_type IS NULL OR business_type IN ('product', 'saas', 'service', 'restaurant', 'ecommerce', 'other'));
  END IF;
END $$;

-- More specific industry category (e.g., "artisan coffee roaster", "B2B HR software")
ALTER TABLE business_profiles ADD COLUMN IF NOT EXISTS industry_category TEXT;

-- Flag for whether we found product images during import
ALTER TABLE business_profiles ADD COLUMN IF NOT EXISTS has_product_images BOOLEAN DEFAULT FALSE;

-- Index for business type filtering
CREATE INDEX IF NOT EXISTS idx_business_profiles_type ON business_profiles(business_type);

-- ============================================
-- BRANDING TABLE UPDATES
-- ============================================

-- Photography style detection
ALTER TABLE branding ADD COLUMN IF NOT EXISTS photography_style TEXT;

-- Add constraint for valid photography styles
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'branding_photography_style_check'
  ) THEN
    ALTER TABLE branding ADD CONSTRAINT branding_photography_style_check
      CHECK (photography_style IS NULL OR photography_style IN ('lifestyle', 'studio', 'in-context', 'flat-lay', 'editorial', 'none'));
  END IF;
END $$;

-- Tone descriptors array (playful, bold, luxury, friendly, etc.)
ALTER TABLE branding ADD COLUMN IF NOT EXISTS tone_descriptors JSONB DEFAULT '[]'::jsonb;

-- Ensure tagline column exists (should already exist but just in case)
ALTER TABLE branding ADD COLUMN IF NOT EXISTS tagline TEXT;

-- Ensure value_props column exists
ALTER TABLE branding ADD COLUMN IF NOT EXISTS value_props JSONB DEFAULT '[]'::jsonb;
