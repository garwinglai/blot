/**
 * Benchmark readiness probes — cheap "is there any data?" checks that let the
 * benchmark waterfall (resolveBenchmarks) skip layers that provably can't fire.
 *
 * When L1-L4 have no data, every resolution would otherwise pay up to ~7
 * sequential DB round-trips (L1: 2, L2: 1, L3: 1, L4: up to 4) before falling
 * through to the L5-L7 curated tables. These probes collapse that to ~2 cheap
 * LIMIT-1 reads.
 *
 * Data-driven, not a feature flag: once platform_benchmarks or product_learnings
 * has rows, the matching probe returns true and those layers run.
 *
 * Fail-open: any probe error returns true (run the layer). A layer is skipped
 * only when its source is known to be empty.
 *
 * Not memoized. If the probes show up hot, memoize the global platform probe
 * (stable, cron-populated) with a short TTL.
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
