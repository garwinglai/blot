-- ============================================================
-- Feature requests ride the feedback table.
--
-- ⚠️ NOT A NEW TABLE, ON PURPOSE. A feature request is the same
-- shape as the note it used to be filed as: one user, one piece
-- of prose, the page they were on when they thought of it. The
-- only thing that was missing was a name for it, so the ask has
-- its own button in the rail and its own row in the admin list
-- instead of being buried in "Leave a note".
--
-- The CHECK is the whole change. `type` was ('bug','note') and
-- the insert for a third kind fails at the constraint, not in
-- the app — so this must be applied before the button ships or
-- every request 500s.
--
-- ⚠️ APPLY THIS BY HAND IN THE SUPABASE DASHBOARD (SQL editor).
-- The access token is revoked and the MCP connection is
-- read-only, so nothing in this repo can run it for you.
--
-- Rerunnable: the DROP is IF EXISTS and the ADD names the same
-- constraint, so applying it twice is a no-op rather than an
-- error.
-- ============================================================

ALTER TABLE feedback DROP CONSTRAINT IF EXISTS feedback_type_check;

ALTER TABLE feedback
  ADD CONSTRAINT feedback_type_check
  CHECK (type = ANY (ARRAY['bug'::text, 'note'::text, 'feature'::text]));

-- The admin list reads one type at a time, newest first. Without this it is a
-- sequential scan over every bug report ever filed to show ten feature requests.
CREATE INDEX IF NOT EXISTS idx_feedback_type_created
  ON feedback (type, created_at DESC);

COMMENT ON COLUMN feedback.type IS
  'bug | note | feature. "feature" is a feature request, submitted from the "Request a feature" row in the left rail and read at /admin/feedback.';
