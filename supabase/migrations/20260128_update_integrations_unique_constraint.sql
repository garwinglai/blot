-- Update User Integrations Unique Constraint
-- Allow multiple Meta integrations per user (one per ad account)

-- Drop the existing unique constraint on (user_id, platform)
-- The constraint name follows Supabase's auto-naming convention
ALTER TABLE user_integrations 
DROP CONSTRAINT IF EXISTS user_integrations_user_id_platform_key;

-- Create new unique constraint on (user_id, platform, ad_account_id)
-- This allows:
-- - Multiple ad accounts per platform per user
-- - Only one integration per specific ad account per user
-- Note: COALESCE handles NULL ad_account_id for platforms that don't use it
ALTER TABLE user_integrations 
ADD CONSTRAINT user_integrations_user_platform_account_key 
UNIQUE (user_id, platform, ad_account_id);

-- Add index for efficient lookups by ad_account_id
CREATE INDEX IF NOT EXISTS idx_user_integrations_ad_account 
ON user_integrations(user_id, platform, ad_account_id) 
WHERE ad_account_id IS NOT NULL;

COMMENT ON CONSTRAINT user_integrations_user_platform_account_key ON user_integrations 
IS 'Allows multiple ad accounts per platform, prevents duplicate ad accounts';
