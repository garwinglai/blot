-- ============================================================
-- onboarding_leads — what Blot learned about a visitor BEFORE they had an account.
--
-- Signup moved to the end of onboarding. A stranger now types an email and a
-- website, and Blot reads their brand and their landing page before asking them
-- to create anything. All of that work has to live somewhere until there is a
-- user to attach it to, and it has to survive the round trip through Google
-- OAuth or an email confirmation link opened in a different tab that evening.
--
-- ⚠️ THIS IS NOT AN ACCOUNTS TABLE AND `email` IS NOT A LOGIN. It is a lead: the
-- address we can write to if they walk away, and the value we prefill into the
-- signup form so they do not type it twice. Nothing here authenticates anybody.
-- Identity is `token`, held in an httpOnly cookie, and it grants exactly one
-- thing: the ability to read and edit this one row.
--
-- ⚠️ THE ROW IS CLAIMED, NEVER MOVED. At signup, `claim` COPIES this content into
-- the real tables (business_profiles, branding, landing_page_audits,
-- survey_responses) and stamps claimed_by. The lead row stays as it was. That is
-- what makes the claim safely idempotent — an email confirmation link opened
-- twice, or an OAuth callback that fires twice, finds claimed_by already set and
-- does nothing, instead of writing a second brand kit over the first.
--
-- ROWS EXPIRE AFTER 30 DAYS UNCLAIMED. Pruned on write by leadStore, no cron —
-- the same tradeoff landing_page_audits already makes. A claimed row is kept: it
-- is the record of what we told someone before they paid us anything.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.onboarding_leads (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- The httpOnly cookie value. 32 random bytes, base64url. This is the only
  -- credential in the flow, so it is unique and it is never in a URL, a query
  -- string, or a page the browser can read from JavaScript.
  token        TEXT NOT NULL UNIQUE,

  -- ⚠️ NOT UNIQUE, DELIBERATELY. The same person can start the flow twice (a new
  -- browser, a cleared cookie, a second site they own) and a unique constraint
  -- would turn their second attempt into a 500. Deduping leads is a question for
  -- whoever reads them, not a rule the write path should enforce.
  email        TEXT,
  website_url  TEXT,

  -- Where they got to. Drives resume: see lib/onboarding/leadScript.js, which
  -- owns the ordering. Stored as text rather than an enum so adding a stage does
  -- not need a migration on a table whose whole life is one 20-minute session.
  stage        TEXT NOT NULL DEFAULT 'identify',

  -- The fast first read: { name, one_liner, logo_url, favicon, source_url }.
  -- One page, ~4 seconds, enough to ask "is this your website?" before paying
  -- for the full crawl.
  identity     JSONB,

  -- The full brand read, exactly as services/brand/analyzeBrandFromUrl returns
  -- it, so the claim can replay it into business_profiles + branding without
  -- re-crawling. Includes the visual profile, the derived feedstock and the
  -- canonical industry.
  brand        JSONB,

  -- The auditLandingPage result, verbatim. Same shape landing_page_audits
  -- stores, so the claim is a column mapping rather than a translation.
  audit        JSONB,

  -- { adsManagedBy, monthlyAdBudget, acquisitionSource, acquisitionSourceOther }
  -- Same keys as user_profiles.onboarding_state.survey, so the claim can hand
  -- this straight to the existing surveyColumns / surveyResponse writers.
  survey       JSONB,

  -- ⚠️ EVENT IDS, NOT PROSE. [{"t":"survey_answer","q":"adsManagedBy","v":"agency"}]
  -- The words Blot says are replayed from content/onboardingScript.js at render
  -- time. Storing the sentences would freeze a typo into every row written
  -- before it was fixed, and leave people mid-flow reading copy we had already
  -- corrected. This column records what HAPPENED; the script owns what it SOUNDS
  -- like.
  transcript   JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- Confirmed by the visitor at the gate, not guessed. Drives Meta's
  -- special_ad_categories, which is why it is asked once, explicitly, before
  -- signup rather than inferred and discovered later. Canonical label from
  -- playbooks/industriesMeta.js.
  industry     TEXT,

  -- ⚠️ NO FOREIGN KEY, same reasoning as survey_responses. A REFERENCES
  -- auth.users would either cascade this row away when a test account is deleted
  -- or block the deletion. A lead whose user no longer exists is the expected
  -- state here, not corruption.
  claimed_by   UUID,
  claimed_at   TIMESTAMPTZ,

  -- ⚠️ RATE LIMITING, NOT IDENTITY. sha256(ip + APP_SALT), never the address
  -- itself. The analysis behind this row costs real money on a public,
  -- unauthenticated endpoint, and this is how "3 an hour" is counted. Nothing
  -- reads it to learn who someone is and nothing should start.
  ip_hash      TEXT,

  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Re-runnable: CREATE TABLE IF NOT EXISTS is a no-op on an existing table, so any
-- column added to this file after it first ran arrives only via an ALTER. Same
-- lesson as landing_page_audits, where shot_paths was added to the file after the
-- table was live and never reached production.
ALTER TABLE public.onboarding_leads ADD COLUMN IF NOT EXISTS industry TEXT;
ALTER TABLE public.onboarding_leads ADD COLUMN IF NOT EXISTS ip_hash TEXT;

-- The only lookup on the hot path: cookie → row.
CREATE UNIQUE INDEX IF NOT EXISTS idx_onboarding_leads_token
  ON public.onboarding_leads (token);

-- Per-IP rate limiting, and the 30-day prune. Both ask "recent rows", so one
-- index serves both.
CREATE INDEX IF NOT EXISTS idx_onboarding_leads_ip_created
  ON public.onboarding_leads (ip_hash, created_at DESC);

-- Domain dedupe: an unclaimed read of the same site inside 7 days is reused
-- rather than re-crawled. Partial, because a claimed row is somebody's account
-- now and must never be handed to a stranger who typed the same address.
CREATE INDEX IF NOT EXISTS idx_onboarding_leads_site_unclaimed
  ON public.onboarding_leads (website_url, created_at DESC)
  WHERE claimed_by IS NULL;

-- ⚠️ RLS ON WITH ZERO POLICIES, AND THAT IS THE WHOLE ACCESS MODEL.
--
-- Every other table in this app is reached by the signed-in user through their
-- own session. This one has no signed-in user by definition, so there is no
-- auth.uid() to write a policy against — a policy here could only be `true`,
-- which on a table holding email addresses and unclaimed audits would be a
-- public read of every lead we have ever captured.
--
-- Instead: no policies (which denies every role), REVOKE for good measure, and
-- all access through lib/onboarding/leadStore.js using the secret key, which
-- checks the cookie's token BEFORE it selects. service_role has BYPASSRLS.
ALTER TABLE public.onboarding_leads ENABLE ROW LEVEL SECURITY;

-- Defence in depth. RLS with no policies already denies these; this keeps it
-- true even if someone later adds a policy without thinking it through.
REVOKE ALL ON public.onboarding_leads FROM anon, authenticated;

COMMENT ON TABLE public.onboarding_leads IS
  'Pre-signup onboarding. One row per anonymous visitor, keyed by an httpOnly cookie token. Claimed (copied, not moved) into the real tables at signup. Unclaimed rows are pruned after 30 days by lib/onboarding/leadStore.js. Read and written ONLY with the secret key — RLS denies every other role.';

COMMENT ON COLUMN public.onboarding_leads.token IS
  'The httpOnly cookie value and the only credential in the flow. Grants read/write on this row alone. Never appears in a URL.';

COMMENT ON COLUMN public.onboarding_leads.email IS
  'A lead, not a login. Captured so we can write to someone who walks away, and prefilled into the signup form. Not unique — the same person may legitimately start twice.';

COMMENT ON COLUMN public.onboarding_leads.transcript IS
  'Event ids, never prose. The words are replayed from content/onboardingScript.js so a copy fix reaches people already mid-flow.';

COMMENT ON COLUMN public.onboarding_leads.ip_hash IS
  'sha256(ip + salt), for rate limiting a public endpoint that spends real money. Never the address itself.';

-- PostgREST caches the schema and a stale cache looks exactly like a missing
-- migration ("Could not find the column ... in the schema cache"). Supabase
-- reloads on DDL by itself; this makes it certain rather than probable.
NOTIFY pgrst, 'reload schema';

-- Down (manual):
--   DROP TABLE public.onboarding_leads;
--   -- Real lead loss. Export email, website_url, created_at first.
