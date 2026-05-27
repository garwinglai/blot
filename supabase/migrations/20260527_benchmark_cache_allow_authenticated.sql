-- ============================================================
-- Path C cache fix: allow authenticated read+write on benchmark_research_cache.
--
-- Why: original policy was service-role-only, but Path C resolves bands via
-- fusedEmitPlanDocument which runs with a user-scoped supabase client. The
-- cache reads + writes were silently failing — table stayed empty, every
-- refresh paid full LLM cost (~$0.15-0.40, ~15-30s) with no cache hits.
--
-- Safety: the table holds industry-level benchmark data only (CPM bands,
-- CTR bands, etc.) — no PII, no user-specific data. Authenticated read+write
-- is appropriate for the data sensitivity.
-- ============================================================

DROP POLICY IF EXISTS "benchmark_cache_service_all" ON benchmark_research_cache;

CREATE POLICY "benchmark_cache_authenticated_read"
  ON benchmark_research_cache FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "benchmark_cache_authenticated_write"
  ON benchmark_research_cache FOR INSERT
  TO authenticated
  WITH CHECK (true);

CREATE POLICY "benchmark_cache_authenticated_update"
  ON benchmark_research_cache FOR UPDATE
  TO authenticated
  USING (true) WITH CHECK (true);

COMMENT ON TABLE benchmark_research_cache IS
  'Global cache for Tier 2 LLM benchmark research. Authenticated users can read/write (industry data, not PII). Keyed by canonical input dimensions + llm_model. 90-day TTL.';
