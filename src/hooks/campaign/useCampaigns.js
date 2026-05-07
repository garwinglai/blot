import useSWR from "swr";

async function fetchCampaigns() {
  const res = await fetch("/api/campaigns");
  if (!res.ok) throw new Error("Failed to fetch campaigns");
  const data = await res.json();
  return data.campaigns || [];
}

export function useCampaigns() {
  const { data, error, isLoading, isValidating, mutate } = useSWR("campaigns-list", fetchCampaigns);
  return {
    campaigns: data || [],
    error,
    isLoading,
    // isValidating is true during background revalidation (e.g. when the cache
    // has stale data but we're refetching). Callers that gate "not found"
    // logic must wait for both isLoading AND isValidating to settle —
    // otherwise a stale cache lacking a just-created campaign reads as
    // "definitively missing" for one render and flickers an error.
    isValidating,
    mutate,
  };
}
