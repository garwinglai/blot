-- Add campaign_id column to campaign_plans (Meta campaign ID, set when create_campaign succeeds)
ALTER TABLE campaign_plans ADD COLUMN IF NOT EXISTS campaign_id TEXT DEFAULT NULL;

-- Index for lookup by campaign_id (used by cron pipeline and lifecycle actions)
CREATE INDEX IF NOT EXISTS idx_campaign_plans_campaign_id
  ON campaign_plans(user_id, campaign_id) WHERE campaign_id IS NOT NULL;

-- Defensive backfill from JSONB (currently all null, but safe)
UPDATE campaign_plans
  SET campaign_id = plan_data->>'meta_campaign_id'
  WHERE plan_data->>'meta_campaign_id' IS NOT NULL
    AND campaign_id IS NULL;

COMMENT ON COLUMN campaign_plans.campaign_id IS 'Meta campaign ID — set when create_campaign succeeds; links plan to live campaign data';
