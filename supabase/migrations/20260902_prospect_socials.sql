-- ============================================================
-- Social profiles for prospects: TikTok, LinkedIn, and a better Instagram.
--
-- ⚠️ THESE CANNOT COME FROM THE AD LIBRARY. Probed 2026-09-02 across 93
-- advertisers: ZERO carried a tiktok.com or linkedin.com url, and only 4%
-- carried instagram. Nor can they come from a name lookup — ScrapeCreators'
-- LinkedIn endpoints have no search-by-name (you must already hold the slug),
-- and its TikTok user search has no key to verify a match against.
--
-- They come from the BUSINESS'S OWN WEBSITE, whose url 83% of ads carry. A plain
-- HTTP fetch of that page and a read of the footer returned, on 14 live
-- advertisers: instagram 57%, tiktok 36%, linkedin 14% — at zero API cost.
-- That is both the cheapest and the most trustworthy source, because it is the
-- business publishing its own accounts rather than us matching on a name.
-- ============================================================

ALTER TABLE public.prospect_businesses
  -- Where their ads point. Captured free during the sweep from snapshot.link_url;
  -- for businesses swept before this column existed it costs one call to fetch.
  ADD COLUMN IF NOT EXISTS website_url        TEXT,

  -- Bare handle, no @ and no url.
  ADD COLUMN IF NOT EXISTS tiktok_handle      TEXT,

  -- ⚠️ STORES THE KIND TOO: "company/acme" or "in/dr-zach-willis". A firm has a
  -- company page and a solo practitioner has a personal one, and the two url
  -- shapes are not interchangeable — keeping only the slug would make half the
  -- links 404.
  ADD COLUMN IF NOT EXISTS linkedin_slug      TEXT,

  -- ⚠️ WHEN WE LOOKED, NOT WHETHER WE FOUND ANYTHING. A business with no TikTok
  -- is indistinguishable from one we never checked unless this is set, and
  -- without it every re-run would re-fetch all 1,014 sites forever.
  ADD COLUMN IF NOT EXISTS socials_checked_at TIMESTAMPTZ;

-- The work queue: who still needs a website fetch, biggest first.
CREATE INDEX IF NOT EXISTS idx_prospect_businesses_needs_socials
  ON public.prospect_businesses (page_likes DESC NULLS LAST)
  WHERE socials_checked_at IS NULL;

COMMENT ON COLUMN public.prospect_businesses.linkedin_slug IS
  'Profile path including its kind: "company/<slug>" or "in/<slug>". Not the slug alone — the two url shapes differ.';
COMMENT ON COLUMN public.prospect_businesses.socials_checked_at IS
  'When the website was last read for socials. NULL means never looked; a set value with null handles means looked and found none.';

NOTIFY pgrst, 'reload schema';

-- Down (manual):
--   ALTER TABLE public.prospect_businesses
--     DROP COLUMN website_url, DROP COLUMN tiktok_handle,
--     DROP COLUMN linkedin_slug, DROP COLUMN socials_checked_at;
