-- Migration: Remove campaign_drafts table, rewire creative_experiments to campaign_plans
-- campaign_plans is now the single source of truth for campaigns.

-- 1. Add plan_id to creative_experiments (replacing draft_id)
ALTER TABLE creative_experiments ADD COLUMN plan_id UUID REFERENCES campaign_plans(id) ON DELETE CASCADE;
CREATE INDEX idx_creative_experiments_plan ON creative_experiments(plan_id);

-- 2. Drop draft_id FK and column from creative_experiments
ALTER TABLE creative_experiments DROP CONSTRAINT IF EXISTS creative_experiments_draft_id_fkey;
DROP INDEX IF EXISTS idx_creative_experiments_draft;
ALTER TABLE creative_experiments DROP COLUMN IF EXISTS draft_id;

-- 3. Drop campaign_drafts table
DROP TABLE IF EXISTS campaign_drafts;
