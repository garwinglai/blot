import useSWR from "swr";

async function fetcher(url) {
  const res = await fetch(url);
  if (res.status === 404) return { campaign: null };
  if (!res.ok) throw new Error("Failed to fetch campaign");
  return res.json();
}

/**
 * useCampaign(id) — single-row lookup for the campaign detail page.
 *
 * Accepts a Blot UUID or a Meta numeric ID. Returns null when the row
 * doesn't exist yet (e.g. a freshly-created draft whose row hasn't landed).
 * Detail surfaces should NOT use useCampaigns() for this — that fetches the
 * entire campaigns list + a health-scores join just to find one row, which
 * blocks the panel render on cold loads from chat.
 */
export function useCampaign(id) {
  const { data, error, isLoading, isValidating, mutate } = useSWR(
    id ? `/api/campaigns/${id}` : null,
    fetcher,
    { revalidateOnFocus: false },
  );

  return {
    campaign: data?.campaign || null,
    error,
    isLoading,
    isValidating,
    mutate,
  };
}
