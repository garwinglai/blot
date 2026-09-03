-- ============================================================
-- replied — did the outreach actually get an answer.
--
-- The contacted/channel boxes record what WE did. This is the only column that
-- records what came back, which makes it the one that can answer "is any of
-- this working" — reply rate per channel, per category, per size band.
--
-- ⚠️ A REPLY IMPLIES CONTACT, and the write path enforces it (see
-- lib/admin/prospects/contactState.js): ticking replied also ticks contacted,
-- and un-ticking contacted clears replied. A row reading "replied but never
-- contacted" is not a state anyone can act on.
-- ============================================================

ALTER TABLE public.prospect_businesses
  ADD COLUMN IF NOT EXISTS replied    BOOLEAN NOT NULL DEFAULT false,
  -- Kept alongside contacted_at so response TIME is measurable later, not just
  -- response rate. Cheap to store now, impossible to reconstruct afterwards.
  ADD COLUMN IF NOT EXISTS replied_at TIMESTAMPTZ;

-- "Who answered" over a list that will grow past a thousand rows.
CREATE INDEX IF NOT EXISTS idx_prospect_businesses_replied
  ON public.prospect_businesses (replied) WHERE replied;

COMMENT ON COLUMN public.prospect_businesses.replied IS
  'They answered. Implies contacted — enforced in contactState.js, not by a DB constraint, so the UI can fix the coupling in one place.';

NOTIFY pgrst, 'reload schema';

-- Down (manual):
--   ALTER TABLE public.prospect_businesses
--     DROP COLUMN replied, DROP COLUMN replied_at;  -- ⚠️ real response data loss
