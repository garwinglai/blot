-- Phase 2A: Track Meta ad IDs on generated_ads after push
ALTER TABLE generated_ads ADD COLUMN IF NOT EXISTS meta_ad_id TEXT;
CREATE INDEX IF NOT EXISTS idx_generated_ads_meta_ad ON generated_ads(meta_ad_id) WHERE meta_ad_id IS NOT NULL;
