/**
 * benchmarkCache — read/write helpers for Tier 2 benchmark research cache.
 *
 * Cache schema: see supabase/migrations/20260526_create_benchmark_research_cache.sql.
 * Keyed by sha256 of canonical dimensions + llm_model.
 *
 * TTL: 90 days. Industry benchmark sources (Triple Whale, MHI, DTC Pages,
 * Lebesgue) publish mid-year refreshes; 90d catches them without burning
 * LLM cost on near-duplicate plans.
 *
 * Uses service-role client only (never user-scoped). Cache is global —
 * bands are industry-level, not user-specific.
 */

import { createHash } from "node:crypto";

const TTL_DAYS = 90;

/**
 * Canonicalize input dimensions and hash to a stable cache key.
 *
 * Including `llmModel` in the key means upgrading the model automatically
 * invalidates entries computed by the old model — no manual flush needed.
 *
 * @param {Object} dims
 * @param {string} dims.industry
 * @param {string} dims.productType
 * @param {"LOW"|"MID"|"HIGH"} dims.aovBracket
 * @param {string} dims.objective
 * @param {"video"|"static_only"|"mixed"} dims.creativeMix
 * @param {string} [dims.funnelTaxonomyId] - ecom_dtc_v1 | saas_signup_v1
 * @param {string} dims.llmModel
 * @returns {string} sha256 hex
 */
export function computeBenchmarkCacheKey({
  industry, productType, aovBracket, objective, creativeMix, funnelTaxonomyId, llmModel,
}) {
  // funnelTaxonomyId MUST be in the key. The researched bands mean different
  // things per funnel (a "conversion rate" is purchase-per-click in one and
  // signup-per-click in the other), and the remaining dimensions do not
  // separate them — two plans with a null productType would otherwise share
  // one cache entry and the second would read the first funnel's numbers.
  const canonical = [
    norm(industry), norm(productType), norm(aovBracket),
    norm(objective), norm(creativeMix), norm(funnelTaxonomyId), norm(llmModel),
  ].join("|");
  return createHash("sha256").update(canonical).digest("hex");
}

/**
 * Look up a cached band array by canonical key. Returns null when missing
 * or expired. Increments hit_count on a successful hit (best-effort,
 * non-blocking).
 *
 * @returns {Promise<{bands: Array, cached_at: string, llm_model: string} | null>}
 */
export async function getCachedBands({ supabase, cacheKey }) {
  if (!supabase || !cacheKey) return null;

  const { data, error } = await supabase
    .from("benchmark_research_cache")
    .select("bands, cached_at, expires_at, llm_model")
    .eq("cache_key", cacheKey)
    .maybeSingle();

  if (error) {
    console.warn("[benchmarkCache] read failed:", error.message);
    return null;
  }
  if (!data) return null;
  if (Date.parse(data.expires_at) <= Date.now()) return null;

  return { bands: data.bands, cached_at: data.cached_at, llm_model: data.llm_model };
}

/**
 * Upsert a cached band array. Overwrites existing entry (same key = same
 * inputs + same model = same answer should win).
 */
export async function setCachedBands({
  supabase, cacheKey, dimensions, bands, llmModel, llmCostCents = null,
}) {
  if (!supabase || !cacheKey) return;

  const now = new Date();
  const expiresAt = new Date(now.getTime() + TTL_DAYS * 24 * 60 * 60 * 1000);

  const { error } = await supabase
    .from("benchmark_research_cache")
    .upsert({
      cache_key: cacheKey,
      dimensions,
      bands,
      llm_model: llmModel,
      llm_cost_cents: llmCostCents,
      cached_at: now.toISOString(),
      expires_at: expiresAt.toISOString(),
      hit_count: 0,
    }, { onConflict: "cache_key" });

  if (error) {
    console.warn("[benchmarkCache] write failed:", error.message);
  }
}

function norm(v) {
  return String(v ?? "").trim().toLowerCase();
}
