-- Phase 4B: Multi-campaign structure support
-- Adds campaign_role to campaigns (test/scale/combined)
-- Adds campaign_entity_ids JSONB array to campaign_plans (1:N plan-to-campaign)

BEGIN;

-- 1. Campaign role within a multi-campaign plan
ALTER TABLE campaigns
  ADD COLUMN IF NOT EXISTS campaign_role TEXT DEFAULT 'combined'
    CHECK (campaign_role IN ('test', 'scale', 'combined'));

-- 2. Multi-campaign linking on campaign_plans
ALTER TABLE campaign_plans
  ADD COLUMN IF NOT EXISTS campaign_entity_ids JSONB DEFAULT '[]'::jsonb;

-- 3. Backfill: copy existing scalar FK into the new array
UPDATE campaign_plans
SET campaign_entity_ids = jsonb_build_array(
  jsonb_build_object('id', campaign_entity_id::text, 'role', 'combined')
)
WHERE campaign_entity_id IS NOT NULL
  AND (campaign_entity_ids IS NULL OR campaign_entity_ids = '[]'::jsonb);

COMMIT;
