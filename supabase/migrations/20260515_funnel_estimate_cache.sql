-- ============================================================
-- funnel_estimate_cache — global, cross-user cache for AI Call B
--
-- Why: today `funnelEstimator` and `funnelEstimatorGrounded` cache their
-- LLM outputs on `conversation.metadata.strategist_cache`. The cache is
-- per-conversation, so two users in the same bucket
-- (industry × product_type × price × audience × geo × season × ...)
-- each pay full LLM cost the first time they ask "what budget?". Same
-- user in a new conversation also re-pays. With platform_benchmarks
-- (L2 of the cascade) downstream of campaigns running, pre-launch users
-- never see Layer 2 hits — so the LLM tier fires nearly 100% of the time
-- in the cohort that most urgently needs budget guidance.
--
-- This table promotes the hashed-key cache to global scope, keyed on a
-- canonical bucket so the FIRST user in a bucket pays the LLM cost and
-- every subsequent user (any conversation) gets a warm cache hit.
--
-- Access pattern:
--   READ:  cascade hashes the canonical bucket → SELECT by cache_key →
--          return output if expires_at > now() AND schema_ver matches →
--          increment hit_count + set last_hit_at.
--   WRITE: cascade INSERT ON CONFLICT (cache_key) DO NOTHING. Concurrent
--          parallel cold-miss invocations don't double-write.
--   CLEAN: nightly cron deletes rows where expires_at < now().
--   KILL:  bump FUNNEL_CACHE_SCHEMA_VER in code to invalidate everything.
--
-- This table holds bucket-level reasoning (CPM/CTR/CVR ranges + cited
-- sources for a product category × audience × geo × season bucket). The
-- output is NOT personally identifying — it's the same answer every user
-- in the bucket would receive. RLS is locked down to admin-only because
-- writes happen server-side from the cascade, never directly from clients.
-- ============================================================

CREATE TABLE funnel_estimate_cache (
  cache_key   TEXT PRIMARY KEY,                -- sha256 hex of canonical bucket
  kind        TEXT NOT NULL CHECK (kind IN ('pure_recall', 'grounded')),
  bucket      JSONB NOT NULL,                  -- the canonical bucket (debuggable + analytics)
  output      JSONB NOT NULL,                  -- cached LLM output (ranges, sources, caveats)
  schema_ver  INTEGER NOT NULL,                -- bump in code to invalidate all entries
  computed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ NOT NULL,            -- computed_at + 7d at write time
  hit_count   INTEGER NOT NULL DEFAULT 0,
  last_hit_at TIMESTAMPTZ
);

-- Cleanup cron filters on expires_at.
CREATE INDEX idx_funnel_estimate_cache_expires_at
  ON funnel_estimate_cache(expires_at);

-- GIN index for analytics: "top buckets by hit_count", "buckets with
-- low platform_benchmarks coverage", etc.
CREATE INDEX idx_funnel_estimate_cache_bucket
  ON funnel_estimate_cache USING gin (bucket);

COMMENT ON TABLE funnel_estimate_cache IS
  'Global cache for AI Call B (funnelEstimator + funnelEstimatorGrounded) keyed on a canonical product/intent/brand/pixel bucket. Replaces the per-conversation hashed cache previously stored on conversation.metadata.strategist_cache. Bucket-level, no PII.';

COMMENT ON COLUMN funnel_estimate_cache.cache_key IS
  'sha256 hex of canonical bucket (see funnelEstimateCache.js#canonicalBucket).';

COMMENT ON COLUMN funnel_estimate_cache.kind IS
  'Which estimator produced the output: pure_recall (funnelEstimator) | grounded (funnelEstimatorGrounded).';

COMMENT ON COLUMN funnel_estimate_cache.bucket IS
  'The canonical bucket as JSON. Stored for debugging and analytics; cache_key is derived from a sha256 hash of this.';

COMMENT ON COLUMN funnel_estimate_cache.schema_ver IS
  'Bump FUNNEL_CACHE_SCHEMA_VER in code to invalidate all entries (e.g., when bucket shape or LLM prompt changes materially).';

COMMENT ON COLUMN funnel_estimate_cache.expires_at IS
  'computed_at + 7d at write time. Reads enforce expires_at > now(). Cleanup cron deletes expired rows.';

-- RLS: admin-only. The cascade runs server-side with the service-role
-- client; clients never read or write this table directly. Enabling RLS
-- with no policies blocks all authenticated user access — service role
-- bypasses RLS by default.
ALTER TABLE funnel_estimate_cache ENABLE ROW LEVEL SECURITY;
