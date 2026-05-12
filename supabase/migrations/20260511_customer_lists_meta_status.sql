-- Persist Meta's authoritative status signals for custom audiences.
--
-- Why: meta_match_count is unreliable as a process-control signal. Meta returns
-- a privacy floor (1000) for any audience smaller than 1000, so the stored
-- count cannot distinguish "30 matched" from "999 matched". This caused two
-- failures:
--   1. Cron uses match_count thresholds to decide "still matching?" — but
--      match_count can plateau at a non-deterministic value due to the floor,
--      so the cron stops polling on rows that aren't actually done.
--   2. Decision gates (lookalike viability, retention ad set) compute on
--      match_count, which may be inflated by the floor → wrong campaign
--      structure for tiny audiences.
--
-- Meta exposes two authoritative signals on the Custom Audience object:
--   - operation_status.code: 441 = matching in progress; 200 = matching done.
--   - delivery_status.code:  200 = audience usable; 300 = too small to deliver;
--                            400+ = policy/error.
--
-- meta_match_count_is_floor flags the privacy-floor case so callers know the
-- count is "less than 1000, exact hidden" rather than truth.
--
-- All three are nullable: existing rows backfill via the cron's widened query
-- (any row with NULL operation_status gets polled). Decision code falls back
-- to legacy match_count gates while these are NULL.

ALTER TABLE customer_lists
  ADD COLUMN IF NOT EXISTS meta_delivery_status SMALLINT,
  ADD COLUMN IF NOT EXISTS meta_operation_status SMALLINT,
  ADD COLUMN IF NOT EXISTS meta_match_count_is_floor BOOLEAN NOT NULL DEFAULT false;

COMMENT ON COLUMN customer_lists.meta_delivery_status IS
  'Meta Custom Audience delivery_status.code. 200 = usable, 300 = too small, 400+ = error/policy. Null = not polled yet.';

COMMENT ON COLUMN customer_lists.meta_operation_status IS
  'Meta Custom Audience operation_status.code. 441 = matching in progress, 200 = done. Null = not polled yet. Drives cron continuation.';

COMMENT ON COLUMN customer_lists.meta_match_count_is_floor IS
  'True when Meta returned the 1000/1000 privacy floor rather than a real count. UI must not surface a number when true.';

-- Index for cron candidate query: rows where Meta hasn't finished matching
-- (null = never polled; 441 = still matching). Partial index keeps it small —
-- the steady state for a healthy account is mostly status=200 rows.
CREATE INDEX IF NOT EXISTS idx_customer_lists_pending_match
  ON customer_lists (updated_at)
  WHERE meta_operation_status IS NULL OR meta_operation_status = 441;
