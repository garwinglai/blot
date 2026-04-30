-- ============================================================
-- v5 Phase A — pixel_health_snapshots (NEW TABLE)
--
-- Source: BLOT-V5-ARCHITECTURE.md §18 (EMQ + CAPI tracking), §19, §26 (anti-patterns).
-- Phase: A (database substrate, no behavior change).
--
-- One of two locked new tables for v5 (the other is folklore_validation_log).
-- Per §26: "v5 adds exactly 2 new tables" — this table is genuinely new
-- because EMQ + CAPI scoring is a weekly-cadence concern that doesn't fit
-- existing tables.
--
-- Columns (per §18):
--   user_id, pixel_id, snapshot_date,
--   emq_scores JSONB, capi_coverage JSONB, last_fired_per_event JSONB,
--   computed_at
--
-- Phase D populates this via a weekly cron. Phase A only ships the structure.
-- ============================================================

CREATE TABLE IF NOT EXISTS pixel_health_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  pixel_id TEXT NOT NULL,
  snapshot_date DATE NOT NULL,

  emq_scores           JSONB DEFAULT '{}'::jsonb,
  capi_coverage        JSONB DEFAULT '{}'::jsonb,
  last_fired_per_event JSONB DEFAULT '{}'::jsonb,

  computed_at TIMESTAMPTZ DEFAULT NOW(),

  -- One snapshot per (user, pixel, day). Re-runs on the same day overwrite via UPSERT.
  CONSTRAINT pixel_health_snapshots_uniq UNIQUE (user_id, pixel_id, snapshot_date)
);

CREATE INDEX IF NOT EXISTS idx_phs_user_pixel_date
  ON pixel_health_snapshots (user_id, pixel_id, snapshot_date DESC);

ALTER TABLE pixel_health_snapshots ENABLE ROW LEVEL SECURITY;

-- User-scoped policies (mirrors lifecycle_actions / diagnosis_results pattern)
CREATE POLICY "Users can view own pixel health"
  ON pixel_health_snapshots FOR SELECT USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own pixel health"
  ON pixel_health_snapshots FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own pixel health"
  ON pixel_health_snapshots FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own pixel health"
  ON pixel_health_snapshots FOR DELETE USING (auth.uid() = user_id);

-- Service role (cron) writes
CREATE POLICY "Service can insert pixel health"
  ON pixel_health_snapshots FOR INSERT WITH CHECK (true);
CREATE POLICY "Service can update pixel health"
  ON pixel_health_snapshots FOR UPDATE USING (true);

COMMENT ON TABLE  pixel_health_snapshots                      IS 'v5: weekly EMQ + CAPI coverage snapshots per (user, pixel). See BLOT-V5-ARCHITECTURE.md §18.';
COMMENT ON COLUMN pixel_health_snapshots.emq_scores           IS 'EMQ score per event (PageView, AddToCart, Purchase, ...). See BLOT-V5-ARCHITECTURE.md §5 prereqs.';
COMMENT ON COLUMN pixel_health_snapshots.capi_coverage        IS 'CAPI coverage % per event. See BLOT-V5-ARCHITECTURE.md §18.';
COMMENT ON COLUMN pixel_health_snapshots.last_fired_per_event IS 'Last-fired timestamp per event. Used to flag stale events.';
