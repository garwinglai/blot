-- ============================================================
-- giveaway_applications — one row per business applying for the $3k ad spend giveaway.
--
-- The offer: Blot funds $3,000/month of ad spend for ONE US product business.
-- They repay nothing unless the ads make money, and in exchange we may publish
-- what happened as a case study and train the agent on it.
--
-- ⚠️ THE CONSENT IS A COLUMN, NOT A LINE OF MARKETING COPY. The case-study
-- permission is half of what we are actually being paid in, and "it said so on
-- the page" is not a record that a specific person agreed on a specific day.
-- `consents_case_study` is NOT NULL with a CHECK that it is true, so a row that
-- exists is a row that consented — there is no way to store a maybe.
--
-- ⚠️ THE TWO ELIGIBILITY FLAGS ARE STORED EVEN THOUGH THE FORM REQUIRES BOTH.
-- Same reasoning: a claim someone made about their own business is evidence, and
-- the whole point of asking is to be able to point at the answer later when a
-- winner turns out to be a Canadian agency. They are CHECKed true for the same
-- reason as the consent — an ineligible application is not a row we want.
--
-- ⚠️ THIS IS NOT onboarding_leads AND NOT free_tool_runs. Both of those are
-- funnels into an account. This is an inbox with a schema: rows are read by a
-- human, ranked, and mostly declined. Nothing in the product ever reads it, and
-- nothing should start — if a giveaway applicant becomes a customer they go
-- through /start like everyone else.
--
-- RETENTION: kept indefinitely and deliberately not pruned. There is one winner
-- and the rest are the most qualified list this campaign produces — every row is
-- a US product business that raised its hand. About 300 bytes each.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.giveaway_applications (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  first_name            TEXT NOT NULL,
  last_name             TEXT NOT NULL,

  -- ⚠️ TWO COLUMNS FOR ONE ADDRESS, the same split free_tool_runs makes and for
  -- the same reason. `email` is what they typed and what a reply goes to;
  -- `email_normalized` is lowercased and trimmed and is the ONLY thing the
  -- duplicate check ever looks at. One column doing both jobs means
  -- "Sam@acme.com" and "sam@acme.com" are one person to the inbox and two to
  -- the de-duplication, which is exactly the wrong way round.
  email                 TEXT NOT NULL,
  email_normalized      TEXT NOT NULL,

  -- Stored as typed. ⚠️ DELIBERATELY NOT NORMALIZED TO E.164: this is a US-only
  -- offer read by a human who is going to call them, and every normalizer that
  -- has ever touched a phone column has eventually mangled an extension or a
  -- legitimate format into an unreachable number. The form checks it has ten
  -- digits; the person reading it can dial the rest.
  phone                 TEXT NOT NULL,

  website_url           TEXT NOT NULL,
  -- Bare host. Stored rather than derived so the duplicate check is an index hit
  -- instead of a scan with a function on it — and so two people from the same
  -- company applying separately are visible at a glance.
  website_host          TEXT,

  -- ⚠️ A BRACKET, NOT A NUMBER, AND THAT IS A CONVERSION DECISION. A free-text
  -- revenue field on a public form asks a stranger to disclose their exact
  -- annual revenue to someone they have not met, which is where applications
  -- die. A bracket qualifies just as well: this offer needs to tell a $2M
  -- business from a $50k one, and nothing finer than that.
  --
  -- Values come from ARR_BRACKETS in src/content/apply.js. Text rather than an
  -- enum so re-cutting the bands never needs a migration.
  current_arr           TEXT NOT NULL,

  -- ⚠️ CHECKED TRUE, NOT MERELY NOT NULL. See the header. A false here is an
  -- ineligible application, and an ineligible application is not a row.
  is_us_based           BOOLEAN NOT NULL DEFAULT FALSE CHECK (is_us_based),
  is_product_business   BOOLEAN NOT NULL DEFAULT FALSE CHECK (is_product_business),
  consents_case_study   BOOLEAN NOT NULL DEFAULT FALSE CHECK (consents_case_study),

  -- 'new' -> 'reviewing' -> 'accepted' | 'declined'. Moved by hand. Text rather
  -- than an enum because the review process for a one-off giveaway will be
  -- invented while it runs.
  status                TEXT NOT NULL DEFAULT 'new',

  -- Room for the human reading these to write down why. Never shown to anyone
  -- but us.
  notes                 TEXT,

  -- ⚠️ RATE LIMITING, NOT IDENTITY. sha256(ip + salt), truncated — the same
  -- hashIp used by onboarding_leads and free_tool_runs. This form is public and
  -- will carry paid traffic, so it needs a ceiling on how many times one machine
  -- can fill it in. Nothing reads it to learn who someone is.
  ip_hash               TEXT,

  -- Where the click came from: the utm_* / fbclid touch the browser was holding
  -- when it submitted. ⚠️ THIS IS THE ONLY MEASUREMENT THIS PAGE GETS. A
  -- giveaway is promoted across ads, DMs and podcasts at once, and without this
  -- there is no way afterwards to say which of them produced the applications
  -- that were actually any good.
  source                JSONB NOT NULL DEFAULT '{}'::jsonb,

  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Re-runnable: CREATE TABLE IF NOT EXISTS is a no-op on an existing table, so a
-- column added to this file later only arrives via an ALTER. This is the lesson
-- landing_page_audits taught the hard way — shot_paths was added to the file
-- after the table was live and never reached production.
ALTER TABLE public.giveaway_applications ADD COLUMN IF NOT EXISTS website_host TEXT;
ALTER TABLE public.giveaway_applications ADD COLUMN IF NOT EXISTS notes TEXT;
ALTER TABLE public.giveaway_applications ADD COLUMN IF NOT EXISTS source JSONB NOT NULL DEFAULT '{}'::jsonb;

-- ⚠️ ONE APPLICATION PER EMAIL, ENFORCED IN THE DATABASE RATHER THAN THE ROUTE.
-- A unique index is the only version of this that survives two submissions
-- racing each other, which is exactly what a double-clicked button produces. The
-- route reads the violation and answers "you already applied" rather than 500ing.
CREATE UNIQUE INDEX IF NOT EXISTS idx_giveaway_applications_email
  ON public.giveaway_applications (email_normalized);

-- Two people from the same company. NOT unique: that is a thing worth SEEING,
-- not a thing worth refusing — the founder and the head of growth both applying
-- is a signal about how much they want it.
CREATE INDEX IF NOT EXISTS idx_giveaway_applications_host
  ON public.giveaway_applications (website_host);

-- Per-IP rate limiting.
CREATE INDEX IF NOT EXISTS idx_giveaway_applications_ip_created
  ON public.giveaway_applications (ip_hash, created_at DESC);

-- Reading the pile, newest first, filtered by where it got to.
CREATE INDEX IF NOT EXISTS idx_giveaway_applications_status_created
  ON public.giveaway_applications (status, created_at DESC);

-- ⚠️ RLS ON WITH ZERO POLICIES, AND THAT IS THE WHOLE ACCESS MODEL.
--
-- There is no signed-in user here by definition — the applicant does not have an
-- account and is not being asked to make one. So there is no auth.uid() to write
-- a policy against, and any policy could only be `true`, which on a table of
-- names, phone numbers and revenue figures would be a public read of every
-- application. Instead: no policies (which denies every role), REVOKE on top,
-- and all access through lib/giveaway/applicationStore.js with the secret key.
-- service_role has BYPASSRLS. Same model as onboarding_leads and free_tool_runs.
ALTER TABLE public.giveaway_applications ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.giveaway_applications FROM anon, authenticated;

COMMENT ON TABLE public.giveaway_applications IS
  'Applications for the $3k/month ad spend giveaway. One row per business, capped at one per email. Contains names, phone numbers and revenue brackets — read and written ONLY with the secret key, RLS denies every other role. Never pruned: the non-winners are the most qualified list this campaign produces.';

COMMENT ON COLUMN public.giveaway_applications.consents_case_study IS
  'CHECKed true. The case-study permission is half of what we are paid in, so a row that exists is a row that consented — there is no way to store a maybe.';

COMMENT ON COLUMN public.giveaway_applications.current_arr IS
  'A bracket key from ARR_BRACKETS in src/content/apply.js, not a number. A free-text revenue field on a public form is where applications die.';

COMMENT ON COLUMN public.giveaway_applications.phone IS
  'Stored as typed. Deliberately not normalized to E.164 — a human is going to dial this, and every normalizer eventually mangles an extension.';

COMMENT ON COLUMN public.giveaway_applications.source IS
  'The utm_* / fbclid touch the browser held at submit. The only measurement this page gets: a giveaway runs across ads, DMs and podcasts at once.';

NOTIFY pgrst, 'reload schema';

-- Down (manual):
--   DROP TABLE public.giveaway_applications;
--   -- Real list loss. Export every column first: these are hand-raisers, not traffic.
