-- Getting started checklist persistence (dismissed state + completion timestamp).
-- Item completion is derived from branding, campaign_plans tables at query time.
ALTER TABLE user_profiles
ADD COLUMN IF NOT EXISTS getting_started JSONB DEFAULT '{}'::jsonb;
