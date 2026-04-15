-- Phase 1A: Create campaigns table, add campaign_entity_id FK to campaign_plans,
-- backfill existing plans, confirm creative_experiments.draft_id fix.
-- =============================================================================

BEGIN;

-- ============================================================
-- 1. Create campaigns table
-- ============================================================

CREATE TABLE campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'planning'
    CHECK (status IN ('planning','draft','approved','ready','live','paused','completed','imported')),
  source TEXT NOT NULL DEFAULT 'blot'
    CHECK (source IN ('blot','imported')),
  meta_campaign_id TEXT,
  product_id UUID,
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX idx_campaigns_user ON campaigns(user_id);
CREATE INDEX idx_campaigns_meta ON campaigns(meta_campaign_id) WHERE meta_campaign_id IS NOT NULL;

ALTER TABLE campaigns ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view their own campaigns"
  ON campaigns FOR SELECT USING (auth.uid() = user_id);

CREATE POLICY "Users can create their own campaigns"
  ON campaigns FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own campaigns"
  ON campaigns FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own campaigns"
  ON campaigns FOR DELETE USING (auth.uid() = user_id);

-- Service role policies (for cron sync, background jobs)
CREATE POLICY "Service role full access to campaigns"
  ON campaigns FOR ALL TO service_role USING (true) WITH CHECK (true);

CREATE TRIGGER update_campaigns_updated_at
  BEFORE UPDATE ON campaigns
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

COMMENT ON TABLE campaigns IS 'Campaign entity — links plans, creatives, and Meta data. Status: planning→draft→approved→ready→live→paused→completed | imported';

-- ============================================================
-- 2. Add campaign_entity_id to campaign_plans
-- ============================================================

ALTER TABLE campaign_plans
  ADD COLUMN IF NOT EXISTS campaign_entity_id UUID REFERENCES campaigns(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_campaign_plans_campaign_entity
  ON campaign_plans(campaign_entity_id) WHERE campaign_entity_id IS NOT NULL;

-- ============================================================
-- 3. Backfill: create a campaigns row for each existing plan
-- ============================================================

-- Insert campaigns rows derived from existing plans
INSERT INTO campaigns (id, user_id, name, status, source, meta_campaign_id, created_at, updated_at)
SELECT
  gen_random_uuid(),
  cp.user_id,
  COALESCE(cp.plan_data->>'campaign_name', 'Campaign ' || LEFT(cp.id::text, 8)),
  CASE cp.status
    WHEN 'draft'          THEN 'planning'
    WHEN 'approved'       THEN 'approved'
    WHEN 'images_pending' THEN 'approved'
    WHEN 'ready'          THEN 'ready'
    WHEN 'pushed'         THEN 'live'
    ELSE 'planning'
  END,
  'blot',
  cp.campaign_id,  -- TEXT Meta campaign ID from 20260330 migration
  cp.created_at,
  cp.updated_at
FROM campaign_plans cp
WHERE cp.campaign_entity_id IS NULL;

-- Link each plan to its newly created campaign.
-- Match on user_id + created_at + name derivation (unique enough for backfill).
UPDATE campaign_plans cp
SET campaign_entity_id = c.id
FROM campaigns c
WHERE c.user_id = cp.user_id
  AND c.name = COALESCE(cp.plan_data->>'campaign_name', 'Campaign ' || LEFT(cp.id::text, 8))
  AND c.created_at = cp.created_at
  AND cp.campaign_entity_id IS NULL;

-- ============================================================
-- 4. creative_experiments.draft_id — already fixed
-- Migration 20260331_remove_campaign_drafts.sql dropped draft_id
-- and added plan_id. No action needed.
-- ============================================================

COMMIT;
