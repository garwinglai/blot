-- Campaign status taxonomy (planning / in_meta_drafts / live / paused):
-- went_live_at distinguishes a pushed-but-never-live campaign ("in Meta drafts")
-- from one that ran and was later paused ("paused") — both are PAUSED on Meta,
-- so the timestamp is the only reliable tiebreaker at the sync boundary.
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS went_live_at TIMESTAMPTZ;
