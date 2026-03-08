/**
 * Benchmark Refresh — checks staleness and refreshes from curated data.
 * Use stale data for current request (no blocking), refresh for next time.
 */

import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";

const MAX_AGE_DAYS = 90;

export function areBenchmarksStale(fetchedAt, maxAgeDays = MAX_AGE_DAYS) {
  if (!fetchedAt) return true;
  const age = Date.now() - new Date(fetchedAt).getTime();
  return age > maxAgeDays * 24 * 60 * 60 * 1000;
}

/**
 * Fire-and-forget benchmark refresh if stale.
 * Caller should not await: `refreshBenchmarksIfStale(...).catch(() => {})`
 */
export async function refreshBenchmarksIfStale(supabase, userId) {
  const { data: bp } = await supabase
    .from("business_profiles")
    .select("id, industry, benchmarks_fetched_at")
    .eq("user_id", userId)
    .order("last_scraped_at", { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();

  if (!bp?.industry || !areBenchmarksStale(bp.benchmarks_fetched_at)) return;

  const curated = lookupIndustryBenchmarks(bp.industry);
  if (!curated) return;

  await supabase
    .from("business_profiles")
    .update({ industry_benchmarks: curated, benchmarks_fetched_at: new Date().toISOString() })
    .eq("id", bp.id);
}
