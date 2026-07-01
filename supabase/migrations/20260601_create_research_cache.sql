-- ============================================================
-- research_cache — global cache for ScrapeCreators organic-content pages.
--
-- Why: ScrapeCreators bills ~1 credit PER REQUEST (per page), not per item.
-- Competitor research is commodity, shared data — "what is Nike posting" is
-- identical for every user. Caching each paid page by its exact request
-- (endpoint + params + page/cursor) makes the 2nd…Nth fetch of the same page
-- free, across users and across reloads.
--
-- Cache key = sha256 hex of (schema_ver : endpoint : canonical params). The key
-- IS the billing unit — one cached row per paid API call. We store the RAW API
-- JSON (pre-normalization) so changing the normalizer never invalidates the
-- cache; bumping the schema_ver baked into the key does.
--
-- TTL: 12h. Organic engagement counts drift slowly; 12h is fresh enough for
-- research display while collapsing repeat spend.
--
-- Access: writes + reads from the server-side admin (service_role) client only
-- — see src/services/scrapeCreators/researchCache.js. Never user-scoped (the
-- payload is public competitor data, not PII).
-- ============================================================

CREATE TABLE IF NOT EXISTS research_cache (
  cache_key   TEXT PRIMARY KEY,
  source      TEXT NOT NULL,                       -- endpoint path, for debugging + bulk invalidation
  payload     JSONB NOT NULL,                      -- the raw API response for this page (the billing unit)
  cached_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ NOT NULL                 -- cached_at + 12h
);

-- Lookup by expiration for a cleanup cron and freshness checks.
CREATE INDEX IF NOT EXISTS idx_research_cache_expires
  ON research_cache (expires_at);

-- Lookup by source endpoint for bulk invalidation (e.g., refresh one platform).
CREATE INDEX IF NOT EXISTS idx_research_cache_source
  ON research_cache (source);

-- Global cache, not user-scoped. Reads/writes go through the service-role
-- admin client only (bypasses RLS); RLS stays on as a default-deny backstop.
ALTER TABLE research_cache ENABLE ROW LEVEL SECURITY;

CREATE POLICY "research_cache_service_all"
  ON research_cache FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

COMMENT ON TABLE research_cache IS
  'Global cache for ScrapeCreators organic-content pages. Keyed by sha256(schema_ver:endpoint:params). Stores raw API JSON (the per-request billing unit). 12h TTL. Service-role access only.';
