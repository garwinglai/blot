-- Record the answers to the three questions asked at the end of onboarding.
--
-- The answers already live in user_profiles.onboarding_state.survey (JSONB), so
-- these columns are a mirror, not the only copy. They exist for two reasons:
--
--   1. Durability. onboarding_state is a blob the client rewrites wholesale on
--      every step, so a stale write can clobber it. Survey answers are
--      write-once and unrecoverable. lib/onboarding/surveyColumns.js writes only
--      questions that were actually answered, so a later save can never blank an
--      answer already recorded.
--   2. Joins. The question worth asking later is which acquisition source
--      converts to paid, which means joining user_credits. Real columns beat
--      JSON paths for that.
--
-- Deliberately TEXT with no CHECK constraint: the option lists in
-- lib/onboarding/surveyOptions.js are the vocabulary and they will change as we
-- learn where signups come from. A CHECK would mean a migration per option.
-- Expect values from ACQUISITION_SOURCES and ADS_MANAGED_BY there.
--
-- The third answer (monthly ad budget) has NO column on purpose. Nothing reads
-- it yet, so it stays in the JSONB until something does.
--
-- NULL for every user who onboarded before this shipped. The survey only runs
-- during onboarding, so that cohort has no answers and never will.
--
-- Already applied by hand on 2026-08-03. This file exists so a fresh
-- environment matches production; the IF NOT EXISTS clauses make it a no-op
-- against a database that already has the columns.

ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS acquisition_source TEXT;
ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS acquisition_source_other TEXT;
ALTER TABLE public.user_profiles ADD COLUMN IF NOT EXISTS ads_managed_by TEXT;

COMMENT ON COLUMN public.user_profiles.acquisition_source IS
  'How the user found Blot. Values from ACQUISITION_SOURCES in lib/onboarding/surveyOptions.js.';
COMMENT ON COLUMN public.user_profiles.acquisition_source_other IS
  'Free text, only set when acquisition_source = ''other''.';
COMMENT ON COLUMN public.user_profiles.ads_managed_by IS
  'Who runs the user''s ads today. Values from ADS_MANAGED_BY in lib/onboarding/surveyOptions.js.';

-- Down (manual):
--   ALTER TABLE public.user_profiles
--     DROP COLUMN acquisition_source,
--     DROP COLUMN acquisition_source_other,
--     DROP COLUMN ads_managed_by;
--   -- Answers survive in onboarding_state.survey, so this is not data loss.
