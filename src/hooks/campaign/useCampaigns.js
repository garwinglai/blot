import useSWR from "swr";
import { useCallback } from "react";
import { CAMPAIGNS_LIST_KEY } from "./campaignsListKey";

async function fetchCampaigns() {
  const res = await fetch("/api/campaigns");
  if (!res.ok) throw new Error("Failed to fetch campaigns");
  const data = await res.json();
  return data.campaigns || [];
}

export function useCampaigns() {
  const { data, error, isLoading, isValidating, mutate } = useSWR(CAMPAIGNS_LIST_KEY, fetchCampaigns);

  // Delete one or many campaigns. Optimistically drops the rows so the UI
  // updates instantly, fires the bulk DELETE, and writes the filtered list
  // straight into the cache. revalidate:false keeps the await from blocking on
  // a follow-up refetch — for a delete the optimistic filter is authoritative,
  // so the caller's modal can close as soon as the server confirms. Rolls back
  // on failure.
  const deleteCampaigns = useCallback(
    async (ids) => {
      const list = Array.isArray(ids) ? ids.filter(Boolean) : [ids].filter(Boolean);
      if (list.length === 0) return false;
      const idSet = new Set(list);
      try {
        await mutate(
          async (current) => {
            const res = await fetch("/api/campaigns", {
              method: "DELETE",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ids: list }),
              // keepalive lets the request finish even if the user closes the
              // tab or navigates away right after confirming — the delete
              // won't get dropped mid-flight. Body is tiny (just ids), well
              // under the 64KB keepalive cap.
              keepalive: true,
            });
            if (!res.ok) throw new Error("Failed to delete campaigns");
            return (current || []).filter((c) => !idSet.has(c.id));
          },
          {
            optimisticData: (current) => (current || []).filter((c) => !idSet.has(c.id)),
            rollbackOnError: true,
            revalidate: false,
          },
        );
        return true;
      } catch (err) {
        console.error("[useCampaigns] deleteCampaigns:", err);
        return false;
      }
    },
    [mutate],
  );

  return {
    campaigns: data || [],
    error,
    isLoading,
    deleteCampaigns,
    // isValidating is true during background revalidation (e.g. when the cache
    // has stale data but we're refetching). Callers that gate "not found"
    // logic must wait for both isLoading AND isValidating to settle —
    // otherwise a stale cache lacking a just-created campaign reads as
    // "definitively missing" for one render and flickers an error.
    isValidating,
    mutate,
  };
}
