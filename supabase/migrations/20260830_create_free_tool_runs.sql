-- ============================================================
-- free_tool_runs — one row per free-tool analysis, and the email list it exists to build.
--
-- Three public tools (landing page, ad creative, Meta campaign) give away a real
-- Blot analysis in exchange for a verified email address. This table is both
-- halves of that trade: the record of what we analysed, and the list we built.
--
-- ⚠️ THIS IS NOT onboarding_leads AND IT MUST NOT BECOME IT. The two look alike
-- and are not. A lead is somebody mid-signup whose row gets CLAIMED into an
-- account; a tool run is a one-off transaction with a stranger who may never come
-- back. More decisively: the free-tool cap is "once per email per tool", which
-- needs a lookup BY EMAIL — and lib/onboarding/leadStore.js forbids exactly that
-- as its entire access-control model ("There is no getLeadById, no listLeads, no
-- findByEmail"). Bolting an email lookup onto that module would break the one
-- invariant keeping a public endpoint from being a public read of every lead.
--
-- ⚠️ THE CAP IS THE REASON THE ROW OUTLIVES THE ANALYSIS. "Each person can use
-- each tool once" is unenforceable without a durable record of who used what:
-- prune the row nightly and the cap silently resets every night. So the LEAD half
-- (email, tool, website, timestamps) is kept indefinitely — about 200 bytes, and
-- 100k of them is 20MB — while the bulky halves expire on their own clocks below.
--
-- RETENTION, BY WEIGHT:
--   email/website/tool/timestamps  kept forever   the list, and the cap
--   result JSONB                   30 days        3-8KB; the emailed report links
--                                                 back here, and a link that 404s
--                                                 a day later is worse than none
--   uploaded ad image / CSV        deleted at end  the only genuinely bulky input,
--                                  of the run      and dead weight once analysed
--   landing page screenshots       never stored    auditLandingPage runs with
--                                                  storage:null, same as the
--                                                  pre-signup route; Firecrawl's
--                                                  own links outlive the report
--
-- Pruning rides on write (same tradeoff leadStore and the audits list route
-- already make), no cron: `result` is nulled past 30 days, the row stays.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.free_tool_runs (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  -- ⚠️ TWO COLUMNS FOR ONE ADDRESS, ON PURPOSE. `email` is what they typed and
  -- what we write to; `email_normalized` is lowercased and trimmed and is the
  -- ONLY thing the cap is ever checked against. One column doing both jobs means
  -- "Sam@acme.com" and "sam@acme.com" are two different people to the cap and the
  -- same person to the inbox, which is the wrong way round.
  email             TEXT NOT NULL,
  email_normalized  TEXT NOT NULL,

  -- 'landing_page' | 'ad' | 'campaign'. Text rather than an enum so a fourth tool
  -- does not need a migration on a table whose rows are independent of each other.
  tool              TEXT NOT NULL,

  -- ⚠️ REQUIRED ON EVERY TOOL, INCLUDING THE TWO THAT DO NOT OBVIOUSLY NEED IT.
  -- An ad critique and a campaign read are both far better when Blot knows what
  -- the business actually sells, and the site is the cheapest way to learn that
  -- (one page, not the nine-page brand crawl). It is also half the data this whole
  -- exercise is here to collect.
  website_url       TEXT NOT NULL,
  -- Bare host, for the cross-tool identity reuse window. Stored rather than
  -- derived so the lookup is an index hit instead of a scan with a function on it.
  website_host      TEXT,

  -- pending -> verified -> done, or failed. 'pending' is the only status that
  -- will ever spend money when its link is opened; every other status renders
  -- what is already stored. That is what makes the verification link single-use
  -- against our wallet rather than merely single-use against the UI.
  status            TEXT NOT NULL DEFAULT 'pending',

  -- What they submitted, minus any file (which lives in the bucket). Tool-shaped:
  -- { page_url, objective } | { objective, goal, media_kind } | { objective, metrics, economics }
  input             JSONB NOT NULL DEFAULT '{}'::jsonb,

  -- The analysis. Same shape for all three tools so one renderer and one email
  -- template serve everything: { findings[], working[], summary, verdict, ... }.
  -- NULLED by the 30-day prune; the row survives it.
  result            JSONB,

  -- ⚠️ THE HASH, NEVER THE TOKEN. This is a bearer credential that arrives in an
  -- email and unlocks a paid analysis, so it gets password-reset treatment:
  -- sha256 at rest, compared by hash, and the raw value exists only in the link.
  -- A database read must not be enough to run somebody else's analysis.
  verify_token_hash TEXT NOT NULL,
  verified_at       TIMESTAMPTZ,

  -- ⚠️ THERE IS NO RESEND ENDPOINT, SO THERE IS NO RESEND COUNTER. A resend can
  -- only find the run by email address, which is the one lookup freeToolStore
  -- exists to forbid — and a public endpoint that mails an address on request is
  -- a way to mail a stranger repeatedly. "Fill the form in again" does the same
  -- job: a pending run has spent nothing, so it has not used up the free go.
  -- This column records when the ONE verification email went out, for support.
  last_sent_at      TIMESTAMPTZ,

  -- ⚠️ RATE LIMITING, NOT IDENTITY. sha256(ip + salt), truncated, never the
  -- address itself. Same function and the same reasoning as onboarding_leads:
  -- the analysis behind this row costs real money on an endpoint anyone can
  -- reach, and this is how "3 an hour" is counted. Nothing reads it to learn who
  -- someone is and nothing should start.
  ip_hash           TEXT,

  -- Bucket path of the uploaded creative or CSV, deleted the moment the run
  -- finishes. Kept as a column (not just derived from the id) so an orphan sweep
  -- can find files whose run died before it could clean up after itself.
  upload_path       TEXT,

  -- When the UNRUN link stops working. 24 hours: long enough for someone who
  -- checks email in the evening, short enough that a leaked link in a forwarded
  -- message is not a standing invitation to spend our money.
  expires_at        TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours'),

  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Re-runnable: CREATE TABLE IF NOT EXISTS is a no-op on an existing table, so any
-- column added to this file later arrives only via an ALTER. This is the lesson
-- landing_page_audits taught the hard way — shot_paths was added to the file after
-- the table was live and never reached production.
ALTER TABLE public.free_tool_runs ADD COLUMN IF NOT EXISTS website_host TEXT;
ALTER TABLE public.free_tool_runs ADD COLUMN IF NOT EXISTS upload_path TEXT;
ALTER TABLE public.free_tool_runs ADD COLUMN IF NOT EXISTS last_sent_at TIMESTAMPTZ;

-- The cap. Every submission asks this exact question before anything else
-- happens, so it is the one index that must never be missing.
CREATE INDEX IF NOT EXISTS idx_free_tool_runs_email_tool
  ON public.free_tool_runs (email_normalized, tool);

-- Link -> row, on every open of the verification link.
CREATE UNIQUE INDEX IF NOT EXISTS idx_free_tool_runs_token
  ON public.free_tool_runs (verify_token_hash);

-- Per-IP rate limiting.
CREATE INDEX IF NOT EXISTS idx_free_tool_runs_ip_created
  ON public.free_tool_runs (ip_hash, created_at DESC);

-- Cross-tool identity reuse: the same domain arriving at a second tool inside a
-- week is not crawled again. Partial, because a run with no stored result has no
-- identity to hand over.
CREATE INDEX IF NOT EXISTS idx_free_tool_runs_host_created
  ON public.free_tool_runs (website_host, created_at DESC)
  WHERE result IS NOT NULL;

-- ⚠️ RLS ON WITH ZERO POLICIES, AND THAT IS THE WHOLE ACCESS MODEL.
--
-- There is no signed-in user here by definition, so there is no auth.uid() to
-- write a policy against — any policy could only be `true`, which on a table of
-- email addresses would be a public read of the entire list. Instead: no
-- policies (which denies every role), REVOKE on top, and all access through
-- lib/tools/freeToolStore.js with the secret key, which checks the token BEFORE
-- it selects. service_role has BYPASSRLS. Same model as onboarding_leads.
ALTER TABLE public.free_tool_runs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.free_tool_runs FROM anon, authenticated;

COMMENT ON TABLE public.free_tool_runs IS
  'Public free-tool analyses and the email list they exist to build. One row per run, capped at one per (email, tool). The lead half is kept indefinitely because the cap depends on it; result JSONB is nulled after 30 days by lib/tools/freeToolStore.js. Read and written ONLY with the secret key — RLS denies every other role.';

COMMENT ON COLUMN public.free_tool_runs.email_normalized IS
  'Lowercased, trimmed. The ONLY column the once-per-tool cap is checked against. `email` is what they typed and what we write to.';

COMMENT ON COLUMN public.free_tool_runs.verify_token_hash IS
  'sha256 of the link token. The raw value exists only in the emailed URL — a database read must not be enough to run someone else''s analysis.';

COMMENT ON COLUMN public.free_tool_runs.status IS
  'pending -> verified -> done, or failed. Only ''pending'' spends money when its link is opened; every other status renders what is already stored.';

COMMENT ON COLUMN public.free_tool_runs.ip_hash IS
  'sha256(ip + salt), for rate limiting a public endpoint that spends real money. Never the address itself.';


-- ============================================================
-- free-tool-uploads — the ad creative or CSV a stranger dropped in, until the run reads it.
--
-- ⚠️ PRIVATE, AND WITH NO POLICIES AT ALL. Every other bucket in this app is
-- carved into {user_id}/ folders with RLS on the first path segment. There is no
-- user id here, so there is no folder to own and no policy to write — access is
-- the service key or nothing, exactly like the table above.
--
-- ⚠️ THE FILE IS DELETED THE MOMENT THE ANALYSIS FINISHES. It only exists at all
-- because verification comes BEFORE the run: the visitor submits, leaves for
-- their inbox, and the bytes have to wait somewhere in between. Once read they
-- are dead weight, and they are the only genuinely bulky thing in this feature.
-- ============================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'free-tool-uploads',
  'free-tool-uploads',
  false,
  26214400, -- 25MB. Above Gemini's ~18MB inline video ceiling, so the size error
            -- a visitor sees comes from analyzeVideoCreative in plain language
            -- rather than from a storage rejection they cannot act on.
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif',
    'video/mp4', 'video/quicktime', 'video/webm',
    'text/csv', 'application/csv', 'text/plain',
    'application/vnd.ms-excel'  -- what browsers label a .csv on Windows
  ]
)
on conflict (id) do update set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;


-- ============================================================
-- free-tool-shots — the pictures a free landing-page analysis was written from.
--
-- ⚠️ THE CAPTURE HOST EXPIRES ITS URLS WITHIN DAYS AND THE REPORT LIVES FOR 30.
-- Without this, a report opened a week after it was emailed shows findings like
-- "the price is below the fold" with nothing behind them — and a claim the owner
-- cannot check is worth less than no claim at all. This is the same lesson, and
-- the same fix, as the page-shots bucket.
--
-- ⚠️ A SEPARATE BUCKET FROM page-shots, NOT A CORNER OF IT. That one is carved
-- into {user_id}/ folders with RLS on the first path segment; a free-tool run has
-- no user, so its folder is the RUN ID. Putting those in there would quietly
-- break the one invariant its policies rest on.
--
-- ⚠️ SEPARATE FROM free-tool-uploads TOO, because the lifetimes are opposites:
-- an upload is deleted the moment it has been read, and these have to outlive the
-- analysis that produced them.
--
-- SIZE: a rendered page is roughly 400KB-1MB per viewport, so ~1.5MB per landing
-- page run, bounded by the 30-day result prune in lib/tools/freeToolStore.js.
-- ============================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'free-tool-shots',
  'free-tool-shots',
  false,
  20971520, -- 20MB. A very long page rendered at 640px wide lands well under this.
  array['image/jpeg']
)
on conflict (id) do update set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

NOTIFY pgrst, 'reload schema';

-- Down (manual):
--   DROP TABLE public.free_tool_runs;
--   DELETE FROM storage.objects WHERE bucket_id IN ('free-tool-uploads', 'free-tool-shots');
--   DELETE FROM storage.buckets WHERE id IN ('free-tool-uploads', 'free-tool-shots');
--   -- Real list loss. Export email, website_url, tool, created_at first.
