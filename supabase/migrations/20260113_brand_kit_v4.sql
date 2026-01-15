-- Brand Kit V4 Schema Enhancements
-- Adds visual profile extraction, ad guidance, and enhanced ad generation tracking

-- ============================================
-- BRANDING TABLE UPDATES (Visual Profile)
-- ============================================

-- Visual profile from Claude Vision screenshot analysis
-- Stores structured analysis of brand's visual identity
ALTER TABLE branding ADD COLUMN IF NOT EXISTS visual_profile JSONB DEFAULT '{}'::jsonb;

-- Ad generation guidance computed from visual profile
-- Pre-computed recommendations for ad generation
ALTER TABLE branding ADD COLUMN IF NOT EXISTS ad_guidance JSONB DEFAULT '{}'::jsonb;

-- Track which pages were scraped during import
ALTER TABLE branding ADD COLUMN IF NOT EXISTS scraped_pages TEXT[] DEFAULT '{}';

-- Homepage screenshot URL for reference
ALTER TABLE branding ADD COLUMN IF NOT EXISTS homepage_screenshot_url TEXT;

-- Comment on new columns
COMMENT ON COLUMN branding.visual_profile IS 'Claude Vision analysis of homepage screenshot: density, color_scheme, layout_tendency, photography_mood, typography_feel, brand_energy, color_usage';
COMMENT ON COLUMN branding.ad_guidance IS 'Computed guidance for ad generation: recommended_ad_density, recommended_text_integration, lighting_preferences';
COMMENT ON COLUMN branding.scraped_pages IS 'Array of page URLs that were crawled during import';
COMMENT ON COLUMN branding.homepage_screenshot_url IS 'Screenshot of homepage for visual analysis reference';

-- ============================================
-- GENERATED_ADS TABLE UPDATES (V4 Pipeline)
-- ============================================

-- Generation version (to distinguish V4 from older generations)
ALTER TABLE generated_ads ADD COLUMN IF NOT EXISTS generation_version INTEGER DEFAULT 4;

-- Full pipeline execution data (creative direction, layout, etc.)
ALTER TABLE generated_ads ADD COLUMN IF NOT EXISTS pipeline_data JSONB DEFAULT '{}'::jsonb;

-- Quality scores from Claude Vision checkpoints
ALTER TABLE generated_ads ADD COLUMN IF NOT EXISTS quality_scores JSONB DEFAULT '{}'::jsonb;

-- Copywriting data (headline, subhead, cta with per-word specs)
ALTER TABLE generated_ads ADD COLUMN IF NOT EXISTS copy_data JSONB DEFAULT '{}'::jsonb;

-- Link to brand kit used for generation
ALTER TABLE generated_ads ADD COLUMN IF NOT EXISTS branding_id UUID REFERENCES branding(id) ON DELETE SET NULL;

-- Comment on new columns
COMMENT ON COLUMN generated_ads.generation_version IS 'Ad generation pipeline version (4 = V4)';
COMMENT ON COLUMN generated_ads.pipeline_data IS 'Full pipeline execution data: creative_direction, layout, element_prompts, etc.';
COMMENT ON COLUMN generated_ads.quality_scores IS 'Quality checkpoint scores: overall, cohesion, typography, composition';
COMMENT ON COLUMN generated_ads.copy_data IS 'Ad copy with typography specs: headline, subhead, cta, per-word treatments';

-- Index for version filtering
CREATE INDEX IF NOT EXISTS idx_generated_ads_version ON generated_ads(generation_version);
CREATE INDEX IF NOT EXISTS idx_generated_ads_branding ON generated_ads(branding_id);

-- ============================================
-- AD_LAYERS TABLE UPDATES (Enhanced Compositing)
-- ============================================

-- Gaussian blur amount for depth effect (0 = sharp, 8+ = far background)
ALTER TABLE ad_layers ADD COLUMN IF NOT EXISTS blur_amount INTEGER DEFAULT 0;

-- Shadow configuration for consistent lighting
-- { offset_x, offset_y, blur, opacity, color }
ALTER TABLE ad_layers ADD COLUMN IF NOT EXISTS shadow_config JSONB;

-- Typography specification for text layers
-- { font, weight, size, color, letterSpacing, shadow, outline, transform, treatments[] }
ALTER TABLE ad_layers ADD COLUMN IF NOT EXISTS typography_spec JSONB;

-- Depth level for layering (0=background, 50=mid, 100=foreground)
ALTER TABLE ad_layers ADD COLUMN IF NOT EXISTS depth_level INTEGER DEFAULT 50;

-- Whether this layer extends past canvas (edge cropping effect)
ALTER TABLE ad_layers ADD COLUMN IF NOT EXISTS bleeds_edge BOOLEAN DEFAULT FALSE;

-- Comment on new columns
COMMENT ON COLUMN ad_layers.blur_amount IS 'Gaussian blur in pixels for depth effect (far=8+, mid=2-4, sharp=0)';
COMMENT ON COLUMN ad_layers.shadow_config IS 'Shadow settings: { offset_x, offset_y, blur, opacity, color }';
COMMENT ON COLUMN ad_layers.typography_spec IS 'Text layer typography: font, weight, size, color, treatments array';
COMMENT ON COLUMN ad_layers.depth_level IS 'Depth ordering: 0=far background, 50=mid, 100=foreground';
COMMENT ON COLUMN ad_layers.bleeds_edge IS 'Whether layer extends past canvas edges';

-- Update layer_type constraint to include new types
ALTER TABLE ad_layers DROP CONSTRAINT IF EXISTS ad_layers_layer_type_check;
ALTER TABLE ad_layers ADD CONSTRAINT ad_layers_layer_type_check
  CHECK (layer_type IN ('image', 'background', 'foreground', 'text', 'product', 'element', 'logo', 'badge', 'shadow', 'grain'));

-- ============================================
-- AD_GENERATION_STEPS TABLE (Pipeline Tracking)
-- ============================================

-- Track each step of the V4 pipeline for debugging and optimization
CREATE TABLE IF NOT EXISTS ad_generation_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ad_id UUID NOT NULL REFERENCES generated_ads(id) ON DELETE CASCADE,
  step_name TEXT NOT NULL,
  step_order INTEGER NOT NULL,
  input_data JSONB,
  output_data JSONB,
  duration_ms INTEGER,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'completed', 'failed', 'skipped')),
  error_message TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

-- Indexes for step tracking
CREATE INDEX IF NOT EXISTS idx_ad_generation_steps_ad ON ad_generation_steps(ad_id, step_order);
CREATE INDEX IF NOT EXISTS idx_ad_generation_steps_status ON ad_generation_steps(status);

-- Enable RLS
ALTER TABLE ad_generation_steps ENABLE ROW LEVEL SECURITY;

-- RLS Policies (inherit from parent ad)
CREATE POLICY "Users can view steps of their ads"
  ON ad_generation_steps FOR SELECT
  USING (ad_id IN (SELECT id FROM generated_ads WHERE user_id = auth.uid()));

CREATE POLICY "Service role can manage all steps"
  ON ad_generation_steps FOR ALL
  USING (auth.jwt() ->> 'role' = 'service_role');

-- Comment on table
COMMENT ON TABLE ad_generation_steps IS 'Tracks execution of each V4 pipeline step for debugging and optimization';

-- ============================================
-- ASSETS TABLE UPDATES (Enhanced Resolution)
-- ============================================

-- Store original image dimensions for resolution scoring
ALTER TABLE assets ADD COLUMN IF NOT EXISTS original_width INTEGER;
ALTER TABLE assets ADD COLUMN IF NOT EXISTS original_height INTEGER;

-- Resolution quality score (0-100 based on dimensions)
ALTER TABLE assets ADD COLUMN IF NOT EXISTS resolution_score INTEGER;

-- Whether background has been removed
ALTER TABLE assets ADD COLUMN IF NOT EXISTS background_removed BOOLEAN DEFAULT FALSE;

-- URL to background-removed version
ALTER TABLE assets ADD COLUMN IF NOT EXISTS transparent_url TEXT;

-- Comment on new columns
COMMENT ON COLUMN assets.original_width IS 'Original image width in pixels';
COMMENT ON COLUMN assets.original_height IS 'Original image height in pixels';
COMMENT ON COLUMN assets.resolution_score IS 'Quality score 0-100 based on resolution (100 = 2000px+)';
COMMENT ON COLUMN assets.background_removed IS 'Whether background removal has been applied';
COMMENT ON COLUMN assets.transparent_url IS 'URL to PNG with transparent background';

-- Index for high-quality asset filtering
CREATE INDEX IF NOT EXISTS idx_assets_resolution ON assets(resolution_score DESC) WHERE resolution_score IS NOT NULL;
