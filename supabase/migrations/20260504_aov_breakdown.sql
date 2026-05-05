-- ============================================================
-- AOV breakdown — store per-source AOV candidates so the cascade
-- can pick the highest-confidence one without losing the others.
--
-- Sources tracked:
--   past_meta:    Meta insights purchase action_values (most attribution-pure)
--   shopify_meta: Shopify orders filtered to Meta-sourced traffic
--                 (landing_site / referring_site / UTM / fbclid)
--   shopify_all:  Every paid Shopify order (current behavior)
--
-- Cascade rules live in src/lib/db/aovCascade.js. The resolved winner
-- is mirrored into the existing aov_cents / aov_source / aov_sample_size /
-- aov_window_days columns so downstream readers (intake, viability, plan
-- generation) keep working without changes.
--
-- Column shape per source:
--   { cents: int, sample: int, window_days: int, synced_at: iso8601 }
-- ============================================================

ALTER TABLE business_economics
  ADD COLUMN IF NOT EXISTS aov_breakdown jsonb DEFAULT '{}'::jsonb;
