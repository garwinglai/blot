"use client";

import useSWR from "swr";
import { useCallback, useState } from "react";

const fetcher = (url) =>
  fetch(url, { method: "POST" }).then((r) => {
    if (!r.ok) throw new Error(`Synthesis failed (${r.status})`);
    return r.json();
  });

/**
 * useOverviewSynthesis(metaCampaignId)
 *
 * Drives the editorial Overview's headline + section bullets. Reads from
 * /api/campaigns/[id]/refresh-analysis (which itself is content-hash cached
 * — repeat calls without underlying data change are ~50ms and skip the LLM).
 *
 * Returns:
 *   - headline / sinceYouChecked / thingsToWatch / wins — synthesized text
 *   - lastAnalyzedAt — ISO timestamp of the most recent synthesis run
 *   - isLoading — true on initial mount before first response
 *   - isRefreshing — true while a manual Reanalyze is in flight
 *   - refresh() — call to manually re-run (e.g. Reanalyze button)
 *   - error — surfaces transient API failures
 */
export function useOverviewSynthesis(metaCampaignId) {
  const { data, error, isLoading, mutate } = useSWR(
    metaCampaignId ? `/api/campaigns/${metaCampaignId}/refresh-analysis` : null,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateIfStale: false,
      dedupingInterval: 60_000,
    },
  );

  const [isRefreshing, setIsRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    if (!metaCampaignId) return null;
    setIsRefreshing(true);
    try {
      const fresh = await fetcher(`/api/campaigns/${metaCampaignId}/refresh-analysis`);
      await mutate(fresh, { revalidate: false });
      return fresh;
    } finally {
      setIsRefreshing(false);
    }
  }, [metaCampaignId, mutate]);

  const output = data?.output || null;

  return {
    headline: output?.headline || null,
    sinceYouChecked: output?.since_you_last_checked || [],
    thingsToWatch: output?.things_to_watch || [],
    wins: output?.wins || [],
    whatBlotIsHolding: output?.what_blot_is_holding || null,
    lastAnalyzedAt: data?.last_analyzed_at || null,
    cacheHit: data?.cache_hit ?? null,
    isLoading,
    isRefreshing,
    error,
    refresh,
  };
}
