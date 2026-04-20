-- Phase 4I.2: Timed-pause tracking.
--
-- When the user says "pause this campaign for 10 days", Blot records the
-- intended resume date. A cron watcher surfaces a resume recommendation
-- when that date arrives. Additive + nullable — no backfill needed.
-- =============================================================================

BEGIN;

ALTER TABLE campaigns
  ADD COLUMN IF NOT EXISTS resume_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS resume_reason TEXT;

-- The cron query filters on `status = 'paused' AND resume_at <= now()`. A
-- partial index on rows with a resume_at value keeps lookups fast without
-- indexing the much larger set of rows that never use the column.
CREATE INDEX IF NOT EXISTS idx_campaigns_resume_at
  ON campaigns(resume_at)
  WHERE resume_at IS NOT NULL;

COMMENT ON COLUMN campaigns.resume_at IS
  'Phase 4I.2: when set, Blot surfaces a resume recommendation once now() >= resume_at. Cleared on execute (pause without duration, or any resume).';
COMMENT ON COLUMN campaigns.resume_reason IS
  'Phase 4I.2: the user-supplied reason for the timed pause. Displayed on the resume ApprovalCard so the user remembers why they scheduled it.';

COMMIT;
