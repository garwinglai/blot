-- ============================================================
-- landing_page_audits — Blot's read of a landing page, kept so the owner can
-- come back to it and so the next read can say what changed.
--
-- Blot already opens pages in four places, but always as a byproduct of a
-- campaign: the pre-launch check, the analyzer's leak diagnosis, and the two
-- in-chat inspect tools. None of them leave anything an owner can return to.
-- This table backs the standalone Landing Page panel, where reading a page is
-- the whole point rather than a step inside something else.
--
-- ⚠️ A ROW PER RUN, NOT PER URL. Re-analyzing the same page inserts a new row
-- rather than overwriting. That is what makes the history dropdown real and what
-- lets a later read say "was 7.2s, now 2.1s — that is your fix landing", which is
-- the moment the feature earns itself. Overwriting would leave only the current
-- state, which is exactly the half the owner already knows.
--
-- ⚠️ NO SCORE COLUMN, DELIBERATELY. A composite 0-100 would be normalized factors
-- multiplied by weights we invented, and it decays to "everyone gets a 72". The
-- verdict is words, lifted from the analysis body, and the only number presented
-- is Google's own Lighthouse figure, which lives in `speed` and is labelled as
-- Google's wherever it is shown.
--
-- ROWS EXPIRE AFTER 30 DAYS and the panel says so. Pruned by the list route on
-- read (see api/landing-page/audits), user-scoped, no cron.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.landing_page_audits (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  -- ⚠️ SET NULL, NOT CASCADE. The audit is a record of a PAGE; the product is
  -- context that made the ad-to-page match check possible. Deleting a product
  -- must not silently delete the audit history of a page that still exists.
  product_id      UUID REFERENCES public.products(id) ON DELETE SET NULL,

  url             TEXT NOT NULL,
  -- The campaign objective the page was judged against, when the owner named one.
  -- Decides what "converting" means here (a form, a price and a buy, the thing the
  -- ad promised) — see conversionAction in pageAnalysisBrief.
  objective       TEXT,

  -- 'ok' | 'dead' | 'unreachable' | 'failed'. A dead link and a page nobody could
  -- open are different problems with different fixes, and both have to look
  -- different from a page that was read and found fine.
  status          TEXT NOT NULL DEFAULT 'ok',
  error           TEXT,

  -- The read itself.
  verdict         TEXT,
  summary         TEXT,
  -- [{severity, effort, issue, fix, action, viewport, section, source_key}]
  -- `viewport` + `section` are what let a finding scroll the screenshot to the
  -- place it is about. Section numbers RESTART per viewport, so a finding without
  -- its viewport names a place nobody can find.
  findings        JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- What the page already does well. Stored, not derived: it tells the owner what NOT to change
  -- while they act on the findings, and an audit reopened next week without it reads as a list of
  -- complaints about a page Blot apparently found nothing good in.
  working         JSONB NOT NULL DEFAULT '[]'::jsonb,
  -- The readSpeed() reading exactly as measured, so the report can be re-rendered
  -- later without re-measuring, and so a stale reading stays visibly stale.
  speed           JSONB,

  -- The capture host's own link. Short-lived — Firecrawl expires these within
  -- days — so it is a convenience, never the evidence. `shot_paths` is.
  screenshot_url  TEXT,

  -- Where the page's own pictures live in the page-shots bucket, per viewport:
  --   { "mobile": { "path": "...", "width": 640, "height": 12480,
  --                 "section_height": 1344, "truncated": false }, "desktop": {...} }
  --
  -- ⚠️ THE GEOMETRY IS STORED WITH THE PATH ON PURPOSE. Every crop and every
  -- scroll-to-finding is arithmetic on these numbers, and re-deriving them would
  -- mean decoding a multi-megabyte JPEG on each request to learn something that
  -- was known for free at render time.
  --
  -- Null on an audit that predates this, or one whose upload failed. Both render
  -- the findings with no picture rather than an error: losing a page read over a
  -- screenshot would be the wrong trade in every case.
  shot_paths      JSONB,

  -- What the page is built on ('Shopify', 'Webflow', 'Framer', ...), when its own
  -- markup said so. NULL means we could not tell, and that is a real answer the
  -- readers depend on: chat ASKS the owner what their site runs on rather than
  -- guessing, because naming the wrong stack sends them to a settings screen that
  -- does not exist. See services/analysis/onDemand/detectPlatform.js.
  platform        TEXT,

  -- Whose code the page loads, read from its own markup: ["klaviyo.com",
  -- "gorgias.chat", ...]. Company domains, not filenames, and no list of known
  -- vendors anywhere — the domain a script is served from IS its name, and a
  -- hardcoded table would rot the day a vendor renames and answer "unknown" for
  -- every tool not on it.
  --
  -- ⚠️ THIS IS THE ACTIONABLE HALF OF A SLOW PAGE. Google's audits name files
  -- inside a theme bundle, and on Shopify or Wix the owner cannot open any of
  -- them, so "reduce unused JavaScript" is advice addressed to nobody. What they
  -- CAN switch off is a tool they installed. Stored so chat can answer "which of
  -- these should I drop" without re-scraping the page.
  --
  -- WHO, never HOW MUCH: nothing here is a measurement. Timings live in `speed`
  -- and only ever come from Google. See onDemand/thirdPartyScripts.js.
  third_party     JSONB NOT NULL DEFAULT '[]'::jsonb,

  -- What Blot took this page to BE, in its own words: 'a free trial signup',
  -- 'a checkout', 'a call to book'. Free text on purpose — an enum would be our
  -- list of page shapes imposed on businesses we did not think of.
  --
  -- ⚠️ SHOWN TO THE OWNER VERBATIM, which is the point. The model was choosing a
  -- frame silently and every finding hung off it, so a wrong frame surfaced only as
  -- advice that felt off. On blot.dev it read a free-trial page as a checkout and
  -- said to put $59/month on the first screen. On screen, that is caught in a glance.
  page_type       TEXT,

  -- Fingerprint of the page's full text at read time. Lets the next audit of this
  -- URL tell "they changed the page" from "same page, measured again" without
  -- paying for a second look. Cannot see a layout-only change — nothing may treat
  -- a match as proof the page is unchanged, only as proof the words are.
  content_hash    TEXT,

  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ⚠️ ALSO AS AN ALTER, BECAUSE `CREATE TABLE IF NOT EXISTS` IS A NO-OP ON AN
-- EXISTING TABLE. If this file was applied before shot_paths was added to it, the
-- statement above did nothing at all and the column would never arrive — the
-- failure would surface as every audit silently having no screenshot. Idempotent
-- either way, so it is right whether the table is new or already there.
ALTER TABLE public.landing_page_audits
  ADD COLUMN IF NOT EXISTS shot_paths JSONB;
ALTER TABLE public.landing_page_audits
  ADD COLUMN IF NOT EXISTS platform TEXT;
ALTER TABLE public.landing_page_audits
  ADD COLUMN IF NOT EXISTS page_type TEXT;
ALTER TABLE public.landing_page_audits
  ADD COLUMN IF NOT EXISTS third_party JSONB NOT NULL DEFAULT '[]'::jsonb;

-- The history dropdown: this user's audits, newest first.
CREATE INDEX IF NOT EXISTS idx_landing_page_audits_user_created
  ON public.landing_page_audits (user_id, created_at DESC);

-- The before/after lookup: the previous audit of THIS url for THIS user.
CREATE INDEX IF NOT EXISTS idx_landing_page_audits_user_url
  ON public.landing_page_audits (user_id, url, created_at DESC);

ALTER TABLE public.landing_page_audits ENABLE ROW LEVEL SECURITY;

-- ⚠️ TO authenticated WITH A user_id MATCH, NEVER `TO public` WITH `true`.
-- `public` is every role including anon, and policies are OR'd — a permissive
-- policy swallows the scoped one. That exact shape was the cross-user write hole
-- closed across twelve tables in 20260809_rls_drop_permissive_write_policies.sql.
-- service_role has BYPASSRLS, so the server paths need no policy of their own.
-- ⚠️ DROPPED FIRST, BECAUSE THIS FILE HAS TO BE RE-RUNNABLE. `CREATE TABLE IF NOT EXISTS` is a
-- no-op on an existing table, so a column added to this file later only arrives via the ALTER above
-- — and re-running to get it would otherwise die on "policy already exists" before reaching the end.
-- That happened: shot_paths was added here after the table was already live, and the insert failed
-- in production with "Could not find the 'shot_paths' column in the schema cache".
DROP POLICY IF EXISTS "Users read own landing page audits" ON public.landing_page_audits;
CREATE POLICY "Users read own landing page audits"
  ON public.landing_page_audits FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users insert own landing page audits" ON public.landing_page_audits;
CREATE POLICY "Users insert own landing page audits"
  ON public.landing_page_audits FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users delete own landing page audits" ON public.landing_page_audits;
CREATE POLICY "Users delete own landing page audits"
  ON public.landing_page_audits FOR DELETE
  TO authenticated USING (auth.uid() = user_id);

-- No UPDATE policy: an audit is a record of what a page looked like at a moment.
-- Editing one would make the history a record of nothing.

COMMENT ON TABLE public.landing_page_audits IS
  'One row per landing-page analysis run (never overwritten). Backs the Landing Page panel. Rows older than 30 days are pruned by the list route on read.';

COMMENT ON COLUMN public.landing_page_audits.findings IS
  'Ranked by cost, by the model, not by a formula. Each carries viewport + section so the UI can scroll the page screenshot to the place the finding is about.';

COMMENT ON COLUMN public.landing_page_audits.content_hash IS
  'SHA-256 of the page full text at read time. NOT a reliable change signal: measured 2026-08-29, two identical scrapes of an unchanged page hash differently because third-party embeds load intermittently. See landingPage.js.';

-- ⚠️ POSTGREST CACHES THE SCHEMA, AND A STALE CACHE LOOKS EXACTLY LIKE A MISSING MIGRATION.
-- The column can exist in Postgres while the API still answers "Could not find the 'shot_paths'
-- column of 'landing_page_audits' in the schema cache" — which is what a failed insert reported
-- live. Supabase reloads on DDL by itself; this makes it certain rather than probable.
NOTIFY pgrst, 'reload schema';

-- Down (manual):
--   DROP TABLE public.landing_page_audits;
