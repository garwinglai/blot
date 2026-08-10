-- ============================================================
-- campaign_knowledge — what Blot learned from a finished campaign, stored with
-- no link to who ran it.
--
-- Two problems solved at once:
--
--   1. Everything Blot learns today dies with the account. All 45 user-scoped
--      tables cascade from auth.users, product_learnings included, so deleting a
--      user deletes the evidence of every campaign they ever ran.
--   2. Nothing Blot learns is readable across accounts. Every product_learnings
--      read is .eq("user_id", userId), so a new user cold-starts on the
--      hardcoded benchmarks in objectiveProfiles.js no matter how many similar
--      campaigns Blot has already run for other people.
--
-- Simply dropping the cascades would fix (1) and not (2): the orphaned rows
-- still carry a user_id no reader ever matches. This table carries NO user_id at
-- all, which is what makes it both deletion-proof and cross-account readable.
--
-- source_plan_id is the idempotency key, not a link. campaign_plans cascades
-- away with the account, so once the user is deleted the id points at nothing
-- and the row is unlinkable. It exists so re-crystallizing a campaign updates
-- its row instead of adding a second one.
--
-- Written ONLY for settled campaigns (blot_assessment in FINAL_ASSESSMENTS).
-- Provisional mid-flight learnings are explicitly excluded — see
-- lib/ads/business/learningAssessments.js. A campaign that is still running is
-- not evidence yet, and this table is read by strangers.
--
-- Free text (creative_insights.winner_reason, angle labels) is brand-redacted at
-- write time by lib/knowledge/redactBrand.js. It is the one field here that
-- could otherwise carry one user's brand into another user's planning context.
--
-- RLS on with NO policies and anon/authenticated revoked, same as
-- survey_responses: the analysis pipeline reads and writes it with the secret
-- key, and nothing touches it as a signed-in user.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.campaign_knowledge (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source_plan_id        UUID NOT NULL UNIQUE,

  -- Context: the keys a cold-start read matches on.
  industry              TEXT,
  sub_niche             TEXT,
  business_model        TEXT,
  objective             TEXT,
  country               TEXT,
  daily_budget_band     TEXT,

  -- Outcome.
  assessment            TEXT,
  days_with_data        INT,

  -- Benchmarks. Raw counts kept alongside the derived rates so a reader can
  -- re-aggregate properly instead of averaging averages.
  spend_cents           BIGINT,
  impressions           BIGINT,
  clicks                BIGINT,
  result_type           TEXT,
  result_count          BIGINT,
  cpa_cents             INT,
  roas                  NUMERIC,
  ctr_pct               NUMERIC,
  cvr_pct               NUMERIC,
  break_even_cpa_cents  INT,

  -- Creative, structure, and Blot's own moves.
  winning_angles        JSONB,
  losing_angles         JSONB,
  creative_insights     JSONB,
  structure             JSONB,
  decisions             JSONB,

  settled_at            TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The only read shape: "campaigns like this one". Partial because a row with no
-- objective can never match.
CREATE INDEX IF NOT EXISTS idx_campaign_knowledge_lookup
  ON public.campaign_knowledge (objective, industry, daily_budget_band)
  WHERE objective IS NOT NULL;

ALTER TABLE public.campaign_knowledge ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.campaign_knowledge FROM anon, authenticated;

COMMENT ON TABLE public.campaign_knowledge IS
  'De-identified per-campaign learnings. No user_id on purpose: survives account deletion and is readable across accounts. Written only for settled campaigns.';

COMMENT ON COLUMN public.campaign_knowledge.source_plan_id IS
  'Idempotency key, NOT a link. campaign_plans cascades away with the account, after which this points at nothing.';

COMMENT ON COLUMN public.campaign_knowledge.creative_insights IS
  'Brand-redacted at write time by lib/knowledge/redactBrand.js — this is the field that could carry one account brand into another account planning context.';

COMMENT ON COLUMN public.campaign_knowledge.decisions IS
  'Blot own moves and how they landed: [{action_type, recommendation, outcome, day}]. What lets Blot grade its judgment, not just its numbers.';

-- Down (manual):
--   DROP TABLE public.campaign_knowledge;
--   -- Unrecoverable for any account already deleted. Export first.
