"use client";

import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Resolve benchmarks for a campaign via the three-layer cascade
 * (platform_benchmarks → sourced industry × objective → pooled industry → cross).
 *
 * Pass the campaign's display objective ("Lead Generation", "Conversions", etc.)
 * and dailyBudget cents — the API combines those with the user's brand kit
 * (industry, AOV) to determine the benchmark bucket.
 *
 * Returns:
 *   - benchmarks: { ctr_pct, cvr_pct, cpc_cents, cpa_cents, cpl_cents, cpm_cents, roas } | null
 *   - meta: { source, confidence, campaignCount, industry, objective, reason? }
 */
export function useCampaignBenchmarks(campaignId, { objective, dailyBudgetCents } = {}) {
  const params = new URLSearchParams();
  if (objective) params.set("objective", objective);
  if (dailyBudgetCents != null) params.set("dailyBudgetCents", String(dailyBudgetCents));

  const url = campaignId && objective
    ? `/api/campaigns/${campaignId}/benchmarks?${params.toString()}`
    : null;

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
