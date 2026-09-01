-- ─────────────────────────────────────────────────────────────────────────────
-- public_spend — COGS for work done before anyone has an account.
--
-- Run in the Supabase SQL editor. Safe to re-run.
--
-- ⚠️ WHY THIS IS NOT JUST A credit_ledger ROW. `credit_ledger.user_id` is NOT
-- NULL and the table carries an RLS policy keyed on it. Relaxing that column to
-- accommodate rows with no owner would weaken the one constraint protecting
-- every other user's billing history, in order to store something that is not
-- billing history at all: nobody is charged for this, ever. Different fact,
-- different table.
--
-- WHAT LANDS HERE. Everything Blot spends on a stranger:
--   • /start onboarding — the brand crawl (7 Firecrawl pages), the landing
--     audit, industry classification, competitor research. Runs BEFORE signup,
--     so there is no user to attribute it to.
--   • The three free tools at /tools — one real analysis per verified email.
--
-- ⚠️ THIS WAS INVISIBLE, AND THE TRIAL IS WHY IT STOPPED BEING ACCEPTABLE. The
-- whole ledger holds 27 comp rows worth $0.26, because comped work needs a
-- user_id and these calls have none. With a no-card trial in front of every
-- signup, this unmeasured spend sits directly in the acquisition path: the true
-- cost of a signup is this table PLUS that user's trial, and without it the
-- first number is silently zero.
--
-- SHAPE MIRRORS credit_ledger ON PURPOSE — created_at, model, est_cost_usd,
-- metadata are the exact four fields rollUpCogs() reads, so /admin/cogs can
-- concatenate the two sources with no change to the roll-up itself.
--
-- ⚠️ NO EMAIL, NO URL, NO IP. `source` says which surface spent the money and
-- that is all this needs to answer "what do strangers cost us". A cost table is
-- not a place to accumulate identifiers about people who never signed up.
-- ─────────────────────────────────────────────────────────────────────────────

BEGIN;

CREATE TABLE IF NOT EXISTS public.public_spend (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  source       text        NOT NULL,          -- 'onboarding' | 'free_tool'
  action       text,                          -- 'brand' | 'scrape' | 'page_audit' | …
  model        text,                          -- model key or provider slug, as credit_ledger
  est_cost_usd numeric     NOT NULL DEFAULT 0,
  metadata     jsonb       NOT NULL DEFAULT '{}'::jsonb,
  created_at   timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.public_spend IS
  'Provider spend on people with no account (pre-signup onboarding, free tools). '
  'Mirrors credit_ledger''s cost columns so /admin/cogs can union the two. Nobody is '
  'ever charged from this table. Service key only: RLS on, zero policies.';

-- Monthly roll-ups are the only read pattern.
CREATE INDEX IF NOT EXISTS public_spend_created_at_idx ON public.public_spend (created_at DESC);

-- Same posture as trial_grants and free_tool_runs: there is no auth.uid() to
-- write a policy against, so the service key is the only door.
ALTER TABLE public.public_spend ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.public_spend FROM anon, authenticated;

SELECT 'public_spend created' AS status,
       (SELECT count(*) FROM public.public_spend) AS rows;

COMMIT;
