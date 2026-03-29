-- Round 2: Creative Engine — link generated_ads to creative_experiments
ALTER TABLE generated_ads ADD COLUMN IF NOT EXISTS experiment_id UUID
  REFERENCES creative_experiments(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_generated_ads_experiment ON generated_ads(experiment_id);

-- Template-rendered ads have no prompt. Make nullable.
ALTER TABLE generated_ads ALTER COLUMN original_prompt DROP NOT NULL;

COMMENT ON COLUMN generated_ads.experiment_id IS 'FK to creative_experiments — links rendered ad to text brief source';
