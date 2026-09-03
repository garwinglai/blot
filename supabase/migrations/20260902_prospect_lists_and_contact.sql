-- ============================================================
-- Saved prospect lists + outreach tracking.
--
-- Adds three things to the prospects feature:
--   1. prospect_lists        — a sweep saved under a name, so runs accumulate
--                              as history instead of overwriting one big pile
--   2. prospect_list_members — which businesses are in which list (many-to-many)
--   3. contact columns       — whether we have reached out, and on which channel
--
-- ⚠️ ADDITIVE ONLY. prospect_businesses already holds 1,014 real rows from the
-- first sweep. Nothing here drops or rewrites them; the backfill at the bottom
-- adopts them into a starting list so they stay visible in the UI.
--
-- ⚠️ WHY MEMBERSHIP IS A SEPARATE TABLE RATHER THAN A list_id COLUMN. The same
-- advertiser legitimately turns up in two different sweeps, and a list_id column
-- would force a choice: duplicate the business row (so "contacted" is now
-- tracked twice and the two copies disagree) or silently drop it from the second
-- list. Contact state belongs to the BUSINESS — you message a company once, not
-- once per list — so it stays on prospect_businesses while membership fans out.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.prospect_lists (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Named at creation so a run is identifiable later. Two sweeps in one day is
  -- the normal case, which is why this is not derived from the date alone.
  name        TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.prospect_list_members (
  list_id     UUID NOT NULL REFERENCES public.prospect_lists(id) ON DELETE CASCADE,
  page_id     TEXT NOT NULL REFERENCES public.prospect_businesses(page_id) ON DELETE CASCADE,
  -- The keyword that surfaced them IN THIS LIST. Same business, different sweep,
  -- can legitimately be found by a different keyword — that is worth keeping.
  found_via   TEXT,
  added_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (list_id, page_id)
);

-- Reading one list is the only query the table ever serves.
CREATE INDEX IF NOT EXISTS idx_prospect_members_list ON public.prospect_list_members (list_id);
-- "which lists is this business in" — needed to delete a list safely.
CREATE INDEX IF NOT EXISTS idx_prospect_members_page ON public.prospect_list_members (page_id);

-- ⚠️ CONTACT STATE LIVES ON THE BUSINESS, NOT ON THE MEMBERSHIP. See the header.
-- `contacted` is the general flag (covers email, phone, a DM we did not log a
-- channel for); the three channel booleans record WHERE. They are separate
-- columns rather than one text field because a business can be approached on
-- more than one channel, and because a checkbox per column is what the table
-- renders — a single enum would make "IG and LinkedIn" unrepresentable.
ALTER TABLE public.prospect_businesses
  ADD COLUMN IF NOT EXISTS contacted           BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS contacted_linkedin  BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS contacted_instagram BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS contacted_tiktok    BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS contacted_at        TIMESTAMPTZ;

-- The worklist view: who is still untouched, biggest first.
CREATE INDEX IF NOT EXISTS idx_prospect_businesses_uncontacted
  ON public.prospect_businesses (page_likes DESC NULLS LAST) WHERE NOT contacted;

-- prospect_businesses.found_via is SUPERSEDED by prospect_list_members.found_via
-- but deliberately not dropped: it is the keyword that first ever surfaced the
-- business, and dropping a populated column is destructive for no gain.
COMMENT ON COLUMN public.prospect_businesses.found_via IS
  'The keyword that FIRST surfaced this business, ever. Per-list attribution lives on prospect_list_members.found_via.';

-- ⚠️ SAME ACCESS MODEL AS prospect_businesses: RLS on, zero policies, revoked.
-- Reached only through the secret key behind requireAdmin().
ALTER TABLE public.prospect_lists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.prospect_list_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.prospect_lists FROM anon, authenticated;
REVOKE ALL ON public.prospect_list_members FROM anon, authenticated;

-- ---------- Backfill: adopt the existing sweep into a starting list ----------
-- ⚠️ RE-RUNNABLE. Guarded on "no lists exist yet" so running this file twice
-- does not create a second copy of the same list, and ON CONFLICT DO NOTHING so
-- the membership insert is idempotent.
INSERT INTO public.prospect_lists (name)
SELECT 'First sweep'
WHERE NOT EXISTS (SELECT 1 FROM public.prospect_lists)
  AND EXISTS (SELECT 1 FROM public.prospect_businesses);

INSERT INTO public.prospect_list_members (list_id, page_id, found_via)
SELECT l.id, b.page_id, b.found_via
FROM public.prospect_businesses b
CROSS JOIN LATERAL (SELECT id FROM public.prospect_lists ORDER BY created_at LIMIT 1) l
ON CONFLICT (list_id, page_id) DO NOTHING;

NOTIFY pgrst, 'reload schema';

-- Down (manual):
--   DROP TABLE public.prospect_list_members;
--   DROP TABLE public.prospect_lists;
--   ALTER TABLE public.prospect_businesses
--     DROP COLUMN contacted, DROP COLUMN contacted_linkedin,
--     DROP COLUMN contacted_instagram, DROP COLUMN contacted_tiktok,
--     DROP COLUMN contacted_at;   -- ⚠️ real outreach history loss
