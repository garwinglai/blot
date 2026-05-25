"use client";

import useSWR from "swr";

const fetcher = (url) =>
  fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Creatives fetch failed (${r.status})`);
    return r.json();
  });

/**
 * useCreatives(planId)
 *
 * Read-only. Loads angle experiments + generated_ads materialised by the
 * cohort → experiments bridge (at approve-creatives time). Used by
 * LaunchReviewView to render the final per-ad summary before push.
 *
 * The legacy assign/unassign mutations were removed in Phase C — the
 * chat-driven editor writes via cohort-editing tools (seed_cohort,
 * update_creative, remove_creative) instead.
 */
export function useCreatives(planId) {
  const key = planId ? `/api/plans/${planId}/creatives` : null;
  const { data, error, isLoading, mutate } = useSWR(key, fetcher, {
    revalidateOnFocus: false,
  });

  return {
    experiments: data?.experiments || [],
    generatedAds: data?.generatedAds || [],
    isLoading,
    error,
    mutate,
  };
}
