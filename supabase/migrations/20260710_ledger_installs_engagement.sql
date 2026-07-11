-- Enrich the daily ledger so it captures the result event for EVERY objective,
-- not just Sales/Leads. The App objective's result is installs; the Engagement
-- objective's result is post/page engagement — neither was recorded, so those
-- campaigns crystallized empty learnings. These two columns close that gap so
-- product_learnings can build a benchmark for any objective.
--
-- Both default 0 and are additive — existing rows and every existing consumer
-- are untouched. transformCoreRow fills them going forward.

ALTER TABLE campaign_metrics_daily
  ADD COLUMN IF NOT EXISTS installs INTEGER DEFAULT 0,
  ADD COLUMN IF NOT EXISTS engagement INTEGER DEFAULT 0;
