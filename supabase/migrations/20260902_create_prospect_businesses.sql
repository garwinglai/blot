-- ============================================================
-- prospect_businesses — advertisers found in the Meta Ad Library, for outreach.
--
-- One row per Meta page that we have seen running an ad. Populated by a keyword
-- sweep (lib/admin/prospects/sweepProspects.js) driven from /admin/prospects.
--
-- ⚠️ WHY A TABLE AND NOT A LIVE FETCH. Discovering 1000 unique advertisers costs
-- ~60 paid ScrapeCreators calls, and a keyword page is not stable — the same
-- sweep run tomorrow returns a different corpus. Re-fetching on every page load
-- would spend money to show a DIFFERENT list each time, which is useless for
-- working through an outreach list over days.
--
-- ⚠️ THE OFFICIAL META ads_archive API CANNOT POPULATE THIS. It returns only EU
-- (DSA) and political ads; US commercial advertisers are structurally excluded.
-- Rows come from the public Ad Library website via ScrapeCreators, same as the
-- Research panel. See services/scrapeCreators/adLibrary.js.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.prospect_businesses (
  -- Meta's own page id. The natural key: it is what the Ad Library deep link
  -- (view_all_page_id) needs, and it is what makes the sweep idempotent — the
  -- same advertiser surfacing under six keywords upserts one row, not six.
  page_id      TEXT PRIMARY KEY,

  page_name    TEXT NOT NULL,

  -- snapshot.page_categories[0], e.g. "Health & Beauty". Free from the sweep and
  -- the cheapest way to tell a med spa from a supplement brand before messaging.
  category     TEXT,

  -- snapshot.page_like_count. ⚠️ THIS IS THE SORT KEY, and it is a proxy for
  -- business size, NOT for how much they advertise. The honest signal for "how
  -- hard are they buying" is the active ad count, which costs one extra call per
  -- business and was deliberately not bought (measured 2026-09-02: the sweep's
  -- own count is off by 15-370x, so it is not a substitute).
  page_likes   INTEGER,

  -- Handle only ("qureskincare"), never a URL — the profile link is built at
  -- render time so a change to Instagram's URL shape is a one-line fix.
  instagram_handle TEXT,

  -- ⚠️ HOW WE GOT THE HANDLE, BECAUSE THE TWO SOURCES ARE NOT EQUALLY GOOD.
  --   'ad_library' — free, from snapshot.page_profile_uri or link_url. Measured
  --                  2026-09-02: present for only 4% of advertisers (5/113), and
  --                  2 of the 4 checkable ones pointed at a CREATOR or a
  --                  personal account rather than the business (Whatnot ->
  --                  lisamarienap, Willis MedSpa -> drzachwillis). Treat as a
  --                  lead, not as verified.
  --   'companies'  — one paid call to adLibrary/search/companies. Measured 8/10
  --                  coverage and correct where it matched. This is the good one.
  -- Storing the provenance is what lets the table show which links to trust.
  instagram_source TEXT,

  -- The sweep keyword that first surfaced them. Kept for tuning the seed list:
  -- a keyword that only ever returns foreign hotels should be dropped.
  found_via    TEXT,

  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Re-runnable: CREATE TABLE IF NOT EXISTS is a no-op on an existing table, so a
-- column added to this file later reaches production only via an ALTER.
ALTER TABLE public.prospect_businesses ADD COLUMN IF NOT EXISTS instagram_source TEXT;

-- The default view: biggest first. Partial-free ordering — nulls sort last.
CREATE INDEX IF NOT EXISTS idx_prospect_businesses_likes
  ON public.prospect_businesses (page_likes DESC NULLS LAST);

-- "Which rows still need a handle" — the resolve batch's only query.
CREATE INDEX IF NOT EXISTS idx_prospect_businesses_needs_ig
  ON public.prospect_businesses (page_likes DESC NULLS LAST)
  WHERE instagram_handle IS NULL;

-- ⚠️ RLS ON WITH ZERO POLICIES. This is admin-only data reached exclusively
-- through the secret key in lib/admin/prospects/prospectStore.js, behind
-- requireAdmin(). There is no per-user ownership here to write a policy against,
-- so any policy could only be `true` — which would publish our outreach list.
ALTER TABLE public.prospect_businesses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.prospect_businesses FROM anon, authenticated;

COMMENT ON TABLE public.prospect_businesses IS
  'Advertisers discovered in the Meta Ad Library, for outreach. One row per Meta page. Written by the admin keyword sweep with the secret key; RLS denies every other role.';

-- PostgREST caches the schema; a stale cache reads exactly like a missing
-- migration ("Could not find the column ... in the schema cache").
NOTIFY pgrst, 'reload schema';

-- Down (manual):
--   DROP TABLE public.prospect_businesses;
