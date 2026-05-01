"use client";

import useSWR from "swr";

const fetcher = (url) =>
  fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Checkpoints fetch failed (${r.status})`);
    return r.json();
  });

/**
 * usePlanCheckpoints(metaCampaignId)
 *
 * Reads live plan_checkpoints rows via GET /api/campaigns/[id]/checkpoints.
 * Used by V5Timeline. Pre-push plans (no metaCampaignId) return empty.
 */
export function usePlanCheckpoints(metaCampaignId) {
  const { data, error, isLoading, mutate } = useSWR(
    metaCampaignId ? `/api/campaigns/${metaCampaignId}/checkpoints` : null,
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 60_000 },
  );
  return {
    checkpoints: data?.checkpoints || [],
    isLoading,
    error,
    refresh: mutate,
  };
}
