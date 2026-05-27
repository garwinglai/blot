-- ============================================================
-- benchmark_research_cache — Tier 2 cache for the 3-tier band cascade.
--
-- Why: Tier 2 issues an LLM research call (Sonnet 4.6 + built-in web
-- search) that fetches cited bands for the 15-metric catalog. Each
-- call costs $0.10-0.40 and takes 8-20s. Caching by canonical input
-- dimensions makes repeat plans in the same bucket free + instant.
--
-- Cache key dimensions (sha256 hex of canonicalized values):
--   industry × product_type × aov_bracket × objective × creative_mix × llm_model
--
-- Including llm_model in the key means upgrading the model invalidates
-- the cache automatically — no manual flush needed.
--
-- TTL: 90 days. Industry benchmark sources (Triple Whale, MHI, DTC
-- Pages) publish mid-year refreshes; 90d catches them without burning
-- LLM cost on near-duplicate plans.
--
-- Access: writes from server-side (admin client). Reads from server-
-- side at plan generation. No user_id — cache is global across users
-- since the bands are not user-specific (industry-level).
-- ============================================================

CREATE TABLE IF NOT EXISTS benchmark_research_cache (
  cache_key       TEXT PRIMARY KEY,
  dimensions      JSONB NOT NULL,                       -- the original canonicalized inputs for debugging + invalidation queries
  bands           JSONB NOT NULL,                       -- the array of 15 band entries the LLM returned
  llm_model       TEXT NOT NULL,                        -- e.g. "claude-sonnet-4-6" — also part of cache_key
  llm_cost_cents  INTEGER,                              -- for cost tracking; null if not measured
  cached_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at      TIMESTAMPTZ NOT NULL,                 -- cached_at + 90d
  hit_count       INTEGER NOT NULL DEFAULT 0            -- incremented on each cache hit; useful for warming priorities
);

-- Lookup by expiration for cleanup cron and freshness checks.
CREATE INDEX IF NOT EXISTS idx_benchmark_cache_expires
  ON benchmark_research_cache (expires_at);

-- Lookup by industry for bulk invalidation (e.g., when we add a
-- recognized publisher and want to refresh that industry's bands).
CREATE INDEX IF NOT EXISTS idx_benchmark_cache_industry
  ON benchmark_research_cache ((dimensions->>'industry'));

-- No RLS — this is a global cache, not user-scoped. Reads happen via
-- service-role client only (never exposed to user-scoped queries).
ALTER TABLE benchmark_research_cache ENABLE ROW LEVEL SECURITY;

CREATE POLICY "benchmark_cache_service_all"
  ON benchmark_research_cache FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

COMMENT ON TABLE benchmark_research_cache IS
  'Global cache for Tier 2 LLM benchmark research. Keyed by canonical input dimensions + llm_model. 90-day TTL.';

COMMENT ON COLUMN benchmark_research_cache.cache_key IS
  'sha256 hex of canonicalized (industry, product_type, aov_bracket, objective, creative_mix, llm_model). Computed by computeBenchmarkCacheKey().';

COMMENT ON COLUMN benchmark_research_cache.bands IS
  'Array of ExpectedBand entries (see planDataSchema.js). Each band includes its tier=tier2_llm_research source attribution with cited_sources[].';
