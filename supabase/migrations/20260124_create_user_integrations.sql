-- User Integrations Table Updates
-- Adds columns needed for Meta Ads integration

-- Add ad_account_id column for platform-specific account selection
ALTER TABLE user_integrations 
ADD COLUMN IF NOT EXISTS ad_account_id TEXT;

-- Add last_synced_at column for tracking sync status
ALTER TABLE user_integrations 
ADD COLUMN IF NOT EXISTS last_synced_at TIMESTAMPTZ;

-- Add index for quick platform lookups
CREATE INDEX IF NOT EXISTS idx_user_integrations_user_platform 
  ON user_integrations(user_id, platform);

CREATE INDEX IF NOT EXISTS idx_user_integrations_active 
  ON user_integrations(user_id, is_active) 
  WHERE is_active = TRUE;

-- Add comment for documentation
COMMENT ON COLUMN user_integrations.ad_account_id IS 'Platform-specific account ID (e.g., Meta ad account act_xxxxx)';
COMMENT ON COLUMN user_integrations.last_synced_at IS 'Timestamp of last data sync from platform';
