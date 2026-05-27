-- Add descriptions JSONB column to creative_experiments.
-- The cohort editor (creative_cohort_drafts) collects an optional descriptions
-- array per ad alongside primary_texts and headlines, but the bridge to
-- creative_experiments was dropping the field on insert because no column
-- existed. This adds the column so descriptions reach Meta via the push
-- pipeline that joins experiments → generated_ads.

ALTER TABLE creative_experiments
  ADD COLUMN IF NOT EXISTS descriptions JSONB DEFAULT '[]'::jsonb;

COMMENT ON COLUMN creative_experiments.descriptions IS
  'Optional Meta ad description variants per angle. Mirrors the structure of headlines/primary_text — an array of { text } objects deduped across the ads in this experiment.';
