-- ============================================================
-- cohort_vision_cache — caches the Sonnet vision pass output for
-- a cohort's asset set so we don't re-run the LLM when nothing
-- has changed.
--
-- Cache key is sha256 of sorted asset_ids → invalidates
-- automatically when user adds/removes/swaps an asset in the
-- cohort. No TTL: vision output is deterministic given the same
-- inputs, so it's safe to cache indefinitely while the cohort
-- exists.
--
-- Cascades on plan delete: cohort lives or dies with the plan.
--
-- Access: writes via runCohortVisionPass.js (admin client).
-- Reads via user-scoped client for own plans; service role
-- bypasses for cross-plan analytics later.
-- ============================================================

CREATE TABLE cohort_vision_cache (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id     UUID NOT NULL REFERENCES campaign_plans(id) ON DELETE CASCADE,
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

  -- sha256 hex of sorted asset_ids in the cohort. On asset
  -- change, a new row is written (or existing one updated via
  -- the unique constraint).
  cache_key   TEXT NOT NULL,

  -- Vision pass result. Matches the Zod schema in
  -- src/services/analysis/cohortVisionSchema.js:
  -- {
  --   cohort_distinctness, redundant_groups[],
  --   shot_types_present[], shot_types_missing[],
  --   quality_flags[], compliance_flags[],
  --   recommendations[]
  -- }
  result      JSONB NOT NULL,

  -- Which model produced the output. Bump if we change models
  -- so old cache entries get invalidated by a cohort_vision_cache
  -- migration or runtime check.
  model       TEXT,

  cached_at   TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- One cached result per (plan, asset-set) tuple. Concurrent
  -- writers race on this constraint; upsert with onConflict
  -- handles it.
  UNIQUE(plan_id, cache_key)
);

CREATE INDEX idx_cohort_vision_cache_plan ON cohort_vision_cache(plan_id);
CREATE INDEX idx_cohort_vision_cache_user ON cohort_vision_cache(user_id);

ALTER TABLE cohort_vision_cache ENABLE ROW LEVEL SECURITY;

CREATE POLICY "cohort_vision_cache_select_own"
  ON cohort_vision_cache FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "cohort_vision_cache_insert_own"
  ON cohort_vision_cache FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "cohort_vision_cache_update_own"
  ON cohort_vision_cache FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "cohort_vision_cache_delete_own"
  ON cohort_vision_cache FOR DELETE
  USING (auth.uid() = user_id);

CREATE POLICY "cohort_vision_cache_service_insert"
  ON cohort_vision_cache FOR INSERT
  TO service_role
  WITH CHECK (true);

CREATE POLICY "cohort_vision_cache_service_update"
  ON cohort_vision_cache FOR UPDATE
  TO service_role
  USING (true);

COMMENT ON TABLE cohort_vision_cache IS
  'Caches Sonnet vision pass output per cohort. Cache key = sha256 of sorted asset_ids. Invalidates automatically on asset change.';

COMMENT ON COLUMN cohort_vision_cache.cache_key IS
  'sha256 hex of sorted asset_ids in the cohort. Two cohorts with identical asset sets get the same key (and share the cached result).';
