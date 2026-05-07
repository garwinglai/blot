"use client";

import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Fetch the conversation's auto-pulled past-Meta-campaign calibration data.
 * Used by the intake budget simulator so its CPA recommendation pre-matches
 * what plan-gen will compute server-side. Same cache slot the bulk intake
 * controller writes — warming this hook also warms the controller's cache.
 *
 * Returns:
 *   - calibratedMetrics: { meta_cpm_cents, meta_ctr_pct, meta_cvr_pct (null), ... } | null
 *   - campaignCount: number of past campaigns with spend > 0
 *   - matchedCount: subset matching the current objective
 *   - source: "cache_hit" | "fresh_pull" | "no_meta" | "no_campaigns" | "fetch_failed"
 *   - fetchedAt: ISO string | null
 *   - isLoading
 */
export function useCalibratedMetrics({ conversationId, objective } = {}) {
  const url = conversationId && objective
    ? `/api/conversations/${conversationId}/calibrated-metrics?objective=${encodeURIComponent(objective)}`
    : null;

  const { data, error, isLoading } = useSWR(url, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    revalidateIfStale: false,
    dedupingInterval: 60_000,
  });

  return {
    calibratedMetrics: data?.calibrated_metrics ?? null,
    campaignCount: data?.campaign_count ?? 0,
    matchedCount: data?.matched_count ?? 0,
    source: data?.source ?? null,
    fetchedAt: data?.fetched_at ?? null,
    isLoading,
    error: error || data?.error,
  };
}
