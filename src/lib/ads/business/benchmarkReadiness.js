/**
 * Benchmark readiness probes — cheap "is there any data?" checks that let the
 * benchmark waterfall (resolveBenchmarks) skip layers that provably can't fire.
 *
 * WHY: verified 2026-06-02 against the live DB — platform_benchmarks has 0 rows,
 * product_learnings has 0 rows, 0 products have calibrated_metrics. So L1-L4 of
 * the 7-layer waterfall never fire; every resolution falls through to the L5-L7
 * curated tables after up to ~7 wasted sequential DB round-trips (L1: 2, L2: 1,
 * L3: 1, L4: up to 4). These probes collapse that to ~2 cheap LIMIT-1 reads.
 *
 * AUTO-ACTIVATING: these are data-driven, not a manual feature flag. The moment
 * the cron aggregator populates platform_benchmarks, or a user accrues
 * product_learnings, the matching probe returns true and the layers light up on
 * their own — no flag to remember to flip, and the L1-L4 code stays intact (the
 * data moat blueprint is preserved, just not queried when there's nothing there).
 *
 * FAIL-OPEN: any probe error returns true (run the layer). Skipping is only ever
 * done when we're confident the source is empty; on uncertainty we fall back to
 * the original behavior (query the layer, which returns null → falls through).
 * This also keeps existing resolveBenchmarks tests green — their mocks return
 * layer data, and a mock that doesn't handle the probe shape throws → fail-open.
 *
 * NOTE: not memoized in v1. At MVP traffic the two extra LIMIT-1 reads are
 * negligible. If profiling later shows the probes themselves are hot, memoize
 * the global platform probe (stable, cron-populated) with a short TTL.
 */

/**
 * True if this user has ANY product_learnings row. Gates L1 + L2 — both require
 * at least one recent learnings row (L1 reads this product's learnings, L2 the
 * brand aggregate), so with zero rows neither can fire.
 */
export async function hasUserLearnings(supabase, userId) {
  if (!supabase || !userId) return false;
  try {
    const { data } = await supabase
      .from("product_learnings")
      .select("id")
      .eq("user_id", userId)
      .limit(1)
      .maybeSingle();
    return !!data;
  } catch {
    return true; // fail-open: run the layer rather than wrongly skip real data
  }
}

/**
 * True if platform_benchmarks has ANY row. Gates L3 + L4 (the platform exact +
 * progressive-relaxation queries, up to 5 round-trips). Global signal — the
 * table is cron-aggregated across all customers.
 */
export async function hasPlatformBenchmarks(supabase) {
  if (!supabase) return false;
  try {
    const { data } = await supabase
      .from("platform_benchmarks")
      .select("id")
      .limit(1)
      .maybeSingle();
    return !!data;
  } catch {
    return true; // fail-open
  }
}
