/**
 * Layer 2 of the projection cascade — Blot platform benchmarks.
 *
 * Reads the already-resolved benchmark row off contextSnapshot.benchmarks
 * (loadBenchmarks runs the multi-tier resolver upstream). Returns a Layer 2
 * projection only when:
 *   - resolved source is "blot_platform" (the strict per-segment match,
 *     not the relaxed cross-industry fallback)
 *   - campaign_count ≥ 10 (statistical confidence threshold)
 *   - median CPA is a positive number
 *
 * Rationale: the projection cascade only invokes this BETWEEN Layer 1's
 * partial path and Layer 3's funnel estimator. It is genuine real-data
 * signal without being an AI call. Auto-no-ops (returns null) when Blot's
 * platform_benchmarks table doesn't yet have ≥10 matching campaigns — the
 * cascade just falls through to Layer 3 as it does today.
 *
 * Pure synchronous reader — no I/O.
 */

const MIN_CAMPAIGN_COUNT = 10;

/**
 * @param {{ contextSnapshot: Object }} args
 * @returns {{
 *   median_cpa_cents: number,
 *   p25_cpa_cents: number,
 *   p75_cpa_cents: number,
 *   campaign_count: number,
 *   source: "blot_platform",
 * } | null}
 */
export function readPlatformBenchmarkProjection({ contextSnapshot }) {
  const b = contextSnapshot?.benchmarks;
  if (!b) return null;
  if (b.source !== "blot_platform") return null;
  const count = Number(b.campaignCount || b.dataVolume?.campaigns || 0);
  if (count < MIN_CAMPAIGN_COUNT) return null;

  const median = b.cpaCents ?? b.perMetric?.cpa_cents?.point ?? null;
  const p25 = b.perMetric?.cpa_cents?.p25 ?? null;
  const p75 = b.perMetric?.cpa_cents?.p75 ?? null;
  if (!Number.isFinite(median) || median <= 0) return null;

  // Range falls back to a symmetric ±25% bracket when the row predates the
  // p25/p75 columns (legacy benchmark rows). Better than null so the budget
  // sizing has something to work against.
  const lowFallback = Math.round(median * 0.75);
  const highFallback = Math.round(median * 1.25);
  return {
    median_cpa_cents: median,
    p25_cpa_cents: Number.isFinite(p25) && p25 > 0 ? p25 : lowFallback,
    p75_cpa_cents: Number.isFinite(p75) && p75 > 0 ? p75 : highFallback,
    campaign_count: count,
    source: "blot_platform",
  };
}
