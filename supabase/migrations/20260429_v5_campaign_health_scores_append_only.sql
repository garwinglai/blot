-- ============================================================
-- v5 Phase A — campaign_health_scores: convert to append-only with date
--
-- Source: BLOT-V5-ARCHITECTURE.md §19, §20 (top-line dashboard cache).
-- Phase: A (database substrate, no behavior change).
--
-- Today: UNIQUE(user_id, campaign_id) — one current row per campaign.
-- v5:    append-only history — one row per campaign per day.
--
-- Steps (order matters — schema-break safe):
--   1. Add `date` column nullable + `change_from_previous` JSONB.
--   2. Backfill existing rows: date = computed_at::date (no-op on empty table).
--   3. Set `date` NOT NULL.
--   4. Drop UNIQUE(user_id, campaign_id) — confirmed name in pre-flight:
--      campaign_health_scores_user_id_campaign_id_key.
--   5. Add the (user_id, campaign_id, computed_at DESC) index.
--
-- Pre-flight check (already run): table has 0 rows, so backfill is a no-op
-- but the SQL stays for safety in case rows appear before this migration runs.
-- ============================================================

-- 1. Additive columns
ALTER TABLE campaign_health_scores
  ADD COLUMN IF NOT EXISTS date                 DATE,
  ADD COLUMN IF NOT EXISTS change_from_previous JSONB;

-- 2. Backfill date from computed_at for any existing rows
UPDATE campaign_health_scores
   SET date = (computed_at AT TIME ZONE 'UTC')::date
 WHERE date IS NULL;

-- 3. Enforce NOT NULL now that backfill completed
ALTER TABLE campaign_health_scores
  ALTER COLUMN date SET NOT NULL;

-- 4. Drop the UNIQUE(user_id, campaign_id) constraint so we can have one row per (user, campaign, day).
ALTER TABLE campaign_health_scores
  DROP CONSTRAINT IF EXISTS campaign_health_scores_user_id_campaign_id_key;

-- 5. New index per BLOT-V5-ARCHITECTURE.md §19
CREATE INDEX IF NOT EXISTS idx_chs_user_campaign_computed
  ON campaign_health_scores (user_id, campaign_id, computed_at DESC);

COMMENT ON COLUMN campaign_health_scores.date                 IS 'v5: append-only — one row per (user_id, campaign_id, date). See BLOT-V5-ARCHITECTURE.md §19.';
COMMENT ON COLUMN campaign_health_scores.change_from_previous IS 'v5: delta vs previous day''s row (signal-level diff). See BLOT-V5-ARCHITECTURE.md §19.';
