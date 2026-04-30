-- ============================================================
-- v5 Phase A — campaign_metrics_daily / campaign_funnel_daily: video + outbound
--
-- Source: BLOT-V5-ARCHITECTURE.md §18 (Meta API integration), §19.
-- Phase: A (database substrate, no behavior change).
--
-- Adds 8 columns to BOTH tables for video funnel + outbound clicks. Phase D
-- populates them by extending Meta insights pulls (`outbound_clicks`,
-- `unique_outbound_clicks`, `video_3_sec_watched_actions`,
-- `video_thruplay_watched_actions`, `video_p25/p50/p75/p95_watched_actions`).
--
-- INTEGER DEFAULT 0 (not NULL) so:
--  - aggregator math works without coalescing
--  - static creatives keep `0` for video metrics — semantically correct
--    (no hook stage exists for static per §5)
-- ============================================================

ALTER TABLE campaign_metrics_daily
  ADD COLUMN IF NOT EXISTS video_3_sec_watched     INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_thruplay_watched  INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_p25_watched       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_p50_watched       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_p75_watched       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_p95_watched       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS outbound_clicks         INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unique_outbound_clicks  INTEGER DEFAULT 0;

ALTER TABLE campaign_funnel_daily
  ADD COLUMN IF NOT EXISTS video_3_sec_watched     INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_thruplay_watched  INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_p25_watched       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_p50_watched       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_p75_watched       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS video_p95_watched       INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS outbound_clicks         INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS unique_outbound_clicks  INTEGER DEFAULT 0;

COMMENT ON COLUMN campaign_metrics_daily.video_3_sec_watched     IS 'v5: video_3_sec_watched_actions from Meta. Hook-stage signal. See BLOT-V5-ARCHITECTURE.md §18.';
COMMENT ON COLUMN campaign_metrics_daily.video_thruplay_watched  IS 'v5: video_thruplay_watched_actions from Meta. See BLOT-V5-ARCHITECTURE.md §18.';
COMMENT ON COLUMN campaign_metrics_daily.outbound_clicks         IS 'v5: outbound_clicks from Meta. Used for click-stage rate. See BLOT-V5-ARCHITECTURE.md §18.';
COMMENT ON COLUMN campaign_funnel_daily.video_3_sec_watched      IS 'v5: per-ad video_3_sec_watched_actions. See BLOT-V5-ARCHITECTURE.md §18.';
COMMENT ON COLUMN campaign_funnel_daily.outbound_clicks          IS 'v5: per-ad outbound_clicks. See BLOT-V5-ARCHITECTURE.md §18.';
