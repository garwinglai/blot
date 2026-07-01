-- Records when a campaign was created on Meta via push. The ad-review poller
-- (src/app/api/cron/sync-ad-review) opens its approval-detection window at push
-- — NOT at go-live — because Meta reviews ads on creation, even while paused.
-- The window is bounded to 4 days; a campaign drops out for good once its
-- approval notification exists.
--
-- Additive + nullable. Existing campaigns pushed before this feature stay null
-- and are simply never back-polled (no late "approved" notifications).
ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS pushed_at TIMESTAMPTZ;

-- Partial index keeps the poller's gate query fast without indexing the much
-- larger set of never-pushed rows.
CREATE INDEX IF NOT EXISTS idx_campaigns_pushed_at
  ON campaigns(pushed_at)
  WHERE pushed_at IS NOT NULL;

COMMENT ON COLUMN campaigns.pushed_at IS
  'When the campaign was created on Meta via push. Opens the review-approval poll window (4 days). Null = pushed before this feature, or never pushed.';
