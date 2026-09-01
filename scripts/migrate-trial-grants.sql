-- ─────────────────────────────────────────────────────────────────────────────
-- trial_grants — the record that stops "cancel, delete, re-trial".
--
-- Run in the Supabase SQL editor. Safe to re-run (everything is IF NOT EXISTS /
-- ON CONFLICT DO NOTHING).
--
-- ⚠️ NO FOREIGN KEY TO auth.users, AND THAT IS THE ENTIRE POINT OF THE TABLE.
-- The obvious schema hangs this off user_id with ON DELETE CASCADE, which makes
-- it useless for the one job it has: deleting the account would delete the
-- evidence, and the same person signs up again tomorrow for another free week,
-- forever. Keying on the EMAIL and refusing the FK is what lets the row outlive
-- the account. `first_user_id` is kept for debugging only and is deliberately a
-- plain uuid, not a reference.
--
-- ⚠️ THE KEY IS THE NORMALIZED EMAIL, NOT THE EMAIL. lib/tools/freeToolStore.js
-- `normalizeEmail` folds case, strips +tags, rewrites googlemail.com to
-- gmail.com, and drops dots on domains where they are not significant. Writing
-- the raw address here would leave "you+1@gmail.com" as an unlimited trial
-- generator. The application MUST write the normalized form; this column trusts
-- its caller, which is why trialStore.js is the only module that writes it.
--
-- ⚠️ RLS ON WITH ZERO POLICIES, PLUS REVOKE. Same posture as free_tool_runs and
-- onboarding_leads (both verified: rls_enabled = true, policies = 0). There is no
-- auth.uid() to write a policy against — the row is keyed on an email that may
-- belong to no account at all — so the service key is the only door and
-- trialStore.js is the only thing that opens it. A policy here would be a bug,
-- not an improvement.
--
-- WHAT A RETURNING PERSON GETS: the REMAINDER of their original window, because
-- `trial_started_at` is written once and never moved. Sign up on Monday, delete
-- on Tuesday, come back Wednesday, and four days are left. Not a fresh seven.
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

CREATE TABLE IF NOT EXISTS public.trial_grants (
  email_normalized  text        PRIMARY KEY,
  trial_started_at  timestamptz NOT NULL DEFAULT now(),
  first_user_id     uuid,                                  -- debugging only, NOT a reference
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.trial_grants IS
  'One row per person (normalized email) recording when their 7-day trial started. '
  'Deliberately has NO FK to auth.users so it survives account deletion — that is what '
  'stops delete-and-re-trial. Service key only: RLS on, zero policies.';

COMMENT ON COLUMN public.trial_grants.first_user_id IS
  'Debugging only. Intentionally NOT a foreign key — an FK would cascade on account '
  'deletion and defeat the purpose of the table.';

ALTER TABLE public.trial_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.trial_grants FROM anon, authenticated;

-- ── Seed existing accounts ───────────────────────────────────────────────────
--
-- ⚠️ WITHOUT THIS EVERY CURRENT FREE USER IS LOCKED OUT THE MOMENT THE GATE
-- SHIPS. They signed up between Aug 10 and Aug 26, so all six are already well
-- past day 7 by their created_at, and their next click would be a paywall. One
-- of them (ashea) is the most engaged tester on the list and is holding 1,300
-- credits. Owner's call, 2026-08-31: give them a real week from launch.
--
-- Seeded with now() rather than created_at for exactly that reason. Everyone who
-- signs up AFTER this runs gets their true signup moment, written by trialStore.
--
-- Subscribers are seeded too even though the never-subscribed rule already
-- excludes them. It costs nothing, keeps the table a complete record, and means
-- a future cancel-then-return path has a real date to read instead of a hole.
INSERT INTO public.trial_grants (email_normalized, trial_started_at, first_user_id)
SELECT
  -- Mirrors normalizeEmail: lowercase, trim, strip +tag, fold googlemail.
  -- ⚠️ Dot-stripping for gmail is NOT reproduced here and does not need to be —
  -- this seeds 8 known rows, and the app normalizer owns every write after this.
  -- Do not copy this expression as a general-purpose normalizer.
  regexp_replace(
    regexp_replace(lower(trim(u.email)), '\+[^@]*@', '@'),
    '@googlemail\.com$', '@gmail.com'
  ),
  now(),
  u.id
FROM auth.users u
WHERE u.email IS NOT NULL
ON CONFLICT (email_normalized) DO NOTHING;

-- Expect 8 rows, all starting now, and every days_left = 7.
SELECT email_normalized,
       trial_started_at,
       CEIL(EXTRACT(EPOCH FROM (trial_started_at + interval '7 days' - now())) / 86400) AS days_left
FROM public.trial_grants
ORDER BY trial_started_at;

COMMIT;
