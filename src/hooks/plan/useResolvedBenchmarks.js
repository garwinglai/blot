"use client";

import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Resolve benchmarks via the three-layer cascade for callers without a
 * campaign ID — typically the intake budget simulator. Industry/AOV come
 * from the user's brand kit server-side.
 *
 * Returns:
 *   - benchmarks: { cpmCents, ctrPct, cvrPct, cpaCents, cpcCents, cplCents, cppCents, roas, frequency } | null
 *   - meta: { source, confidence, campaignCount, industry, objective, reason? }
 */
export function useResolvedBenchmarks({ objective, dailyBudgetCents, aovCents } = {}) {
  const params = new URLSearchParams();
  if (objective) params.set("objective", objective);
  if (dailyBudgetCents != null) params.set("dailyBudgetCents", String(dailyBudgetCents));
  if (aovCents != null) params.set("aovCents", String(aovCents));

  const url = objective ? `/api/benchmarks/resolve?${params.toString()}` : null;

  const { data, error, isLoading } = useSWR(url, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 60_000,
  });

  return {
    benchmarks: data?.benchmarks ?? null,
    meta: data?.meta ?? null,
    isLoading,
    error: error || data?.error,
  };
}
