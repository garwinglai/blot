-- ============================================================
-- survey_responses — the onboarding survey answers, kept independently of the
-- account that gave them.
--
-- The answers already exist twice on user_profiles: in onboarding_state.survey
-- (JSONB) and in the mirrored columns from 20260803_user_profiles_signup_survey.
-- Both copies sit ON the user's row, so deleting a user deletes the answers with
-- it. That is how the first test accounts' answers were lost. Acquisition data is
-- the one thing that should outlive the account — the question worth answering
-- later is which source converts to paid, and the accounts that churned or were
-- deleted are half of that answer.
--
-- user_id has NO FOREIGN KEY on purpose. REFERENCES auth.users would either
-- cascade this row away (defeating the whole table) or block the account
-- deletion. It is a bare uuid. A row whose user no longer exists is the expected
-- state here, not corruption.
--
-- email and signed_up_at are snapshots taken at write time, for the same reason:
-- once the account is gone there is nothing left to join against.
--
-- ONE ROW PER USER (user_id UNIQUE), updated in place as each of the three
-- questions is answered. The writer (lib/onboarding/surveyResponse.js) sends only
-- answered questions and PostgREST updates only the columns it is sent, so a
-- later save can never blank an earlier answer.
--
-- RLS is ON with NO POLICIES, deliberately. Nothing in the product reads or
-- writes this table as the signed-in user — /api/onboarding/state writes it with
-- the secret key, and service_role has BYPASSRLS. No policy means every other
-- role is denied, which is the correct default for a table users should never be
-- able to edit or delete their own row in.
--
-- No indexes. One row per signup, and every question asked of it is a full-table
-- group by. An index would only be overhead.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.survey_responses (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                  UUID NOT NULL UNIQUE,
  email                    TEXT,
  signed_up_at             TIMESTAMPTZ,
  acquisition_source       TEXT,
  acquisition_source_other TEXT,
  ads_managed_by           TEXT,
  monthly_ad_budget        TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.survey_responses ENABLE ROW LEVEL SECURITY;

-- Defense in depth. RLS with no policies already denies these roles; this makes
-- it true even if someone adds a policy later without thinking it through.
REVOKE ALL ON public.survey_responses FROM anon, authenticated;

-- Backfill from the copies that still exist. ON CONFLICT DO NOTHING makes this
-- file safe to re-run; it will never overwrite a live answer with an older one.
INSERT INTO public.survey_responses (
  user_id, email, signed_up_at,
  acquisition_source, acquisition_source_other, ads_managed_by, monthly_ad_budget
)
SELECT
  p.user_id,
  p.email,
  p.created_at,
  p.onboarding_state->'survey'->>'acquisitionSource',
  p.onboarding_state->'survey'->>'acquisitionSourceOther',
  p.onboarding_state->'survey'->>'adsManagedBy',
  p.onboarding_state->'survey'->>'monthlyAdBudget'
FROM public.user_profiles p
WHERE p.user_id IS NOT NULL
  AND (
    p.onboarding_state->'survey'->>'acquisitionSource' IS NOT NULL
    OR p.onboarding_state->'survey'->>'adsManagedBy' IS NOT NULL
    OR p.onboarding_state->'survey'->>'monthlyAdBudget' IS NOT NULL
  )
ON CONFLICT (user_id) DO NOTHING;

COMMENT ON TABLE public.survey_responses IS
  'Onboarding survey answers, one row per user, kept after the account is deleted. user_id has no FK on purpose. Values come from ACQUISITION_SOURCES / ADS_MANAGED_BY / MONTHLY_AD_BUDGETS in lib/onboarding/surveyOptions.js.';

COMMENT ON COLUMN public.survey_responses.user_id IS
  'auth.users id at the time of the answer. Intentionally NOT a foreign key — the row must survive the user being deleted.';

COMMENT ON COLUMN public.survey_responses.email IS
  'Snapshot at write time. The only way to identify the respondent once the account is gone.';

COMMENT ON COLUMN public.survey_responses.monthly_ad_budget IS
  'Self-reported budget bucket. Has no user_profiles column — this table is its only durable home.';

-- Down (manual):
--   DROP TABLE public.survey_responses;
--   -- Real data loss for any deleted account. Export first.
