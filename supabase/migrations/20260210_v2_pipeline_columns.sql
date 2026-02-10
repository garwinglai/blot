-- ============================================
-- V2 Pipeline — Additional columns on generated_ads
-- ============================================

-- Strategic angle used (benefit, social_proof, promo, etc.)
ALTER TABLE generated_ads ADD COLUMN IF NOT EXISTS angle TEXT;

-- Template ID from the v2 template registry
ALTER TABLE generated_ads ADD COLUMN IF NOT EXISTS template_id TEXT;

-- Background class (FLAT_COLOR, GRADIENT, SURFACE_PHOTO, STUDIO_SHADOW, LIFESTYLE_CROP)
ALTER TABLE generated_ads ADD COLUMN IF NOT EXISTS bg_class TEXT;

-- Which product image was used (asset ID or URL)
ALTER TABLE generated_ads ADD COLUMN IF NOT EXISTS product_id TEXT;

-- Comments
COMMENT ON COLUMN generated_ads.angle IS 'Strategic ad angle (benefit, promo, social_proof, etc.)';
COMMENT ON COLUMN generated_ads.template_id IS 'V2 template registry key';
COMMENT ON COLUMN generated_ads.bg_class IS 'Background class (FLAT_COLOR, GRADIENT, etc.)';
COMMENT ON COLUMN generated_ads.product_id IS 'Product image asset ID or URL';

-- Index for filtering by angle/template (useful for performance analysis)
CREATE INDEX IF NOT EXISTS idx_generated_ads_angle ON generated_ads(angle);
CREATE INDEX IF NOT EXISTS idx_generated_ads_template ON generated_ads(template_id);
