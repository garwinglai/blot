"use client";

import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Resolve benchmarks via the 7-layer cascade (master §6) for callers without
 * a campaign ID — typically the intake budget simulator. Industry/AOV come
 * from the user's brand kit server-side.
 *
 * Phase E adds optional v5 dims (productId for L1 lookup, audienceRole +
 * marginTier for §7 platform_benchmarks slicing). All optional — caller
 * passes none and gets v4-equivalent behavior.
 *
 * Returns:
 *   - benchmarks: { cpmCents, ctrPct, cvrPct, cpaCents, cpcCents, cplCents,
 *                   cppCents, roas, frequency, lpvRatePct, atcPerLpvPct,
 *                   purchasePerAtcPct } | null
 *   - meta: { source, layer, layerName, confidence, campaignCount, dataVolume,
 *             attributionText, audienceRole, marginTier, industry, objective,
 *             reason? }
 */
export function useResolvedBenchmarks({
  objective, dailyBudgetCents, aovCents,
  productId, audienceRole, marginTier,
} = {}) {
  const params = new URLSearchParams();
  if (objective) params.set("objective", objective);
  if (dailyBudgetCents != null) params.set("dailyBudgetCents", String(dailyBudgetCents));
  if (aovCents != null) params.set("aovCents", String(aovCents));
  if (productId) params.set("productId", productId);
  if (audienceRole) params.set("audienceRole", audienceRole);
  if (marginTier) params.set("marginTier", marginTier);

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
