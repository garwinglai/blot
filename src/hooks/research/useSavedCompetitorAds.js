import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * SWR hook for the current user's saved competitor ads. Returns ads sorted
 * by saved_at desc; the `savedIds` Set is convenient for "is this ad saved?"
 * checks in search-result lists.
 */
export function useSavedCompetitorAds() {
  const { data, error, isLoading, mutate } = useSWR("/api/research/saved", fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 5000,
  });

  const ads = data?.ads || [];
  const savedIds = new Set(ads.map((a) => a.meta_ad_id));

  return {
    ads,
    savedIds,
    isLoading,
    error: error || data?.error,
    mutate,
  };
}

/**
 * Save an ad. Idempotent — saving an already-saved ad returns the existing row.
 * Returns the saved row so callers can populate their cache optimistically.
 */
export async function saveCompetitorAd({ meta_ad_id, search_term, ad_data }) {
  const res = await fetch("/api/research/saved", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ meta_ad_id, search_term, ad_data }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Failed to save ad");
  return data.ad;
}

/**
 * Unsave by row id (the saved_competitor_ads.id, not the meta ad id).
 */
export async function unsaveCompetitorAd(id) {
  const res = await fetch(`/api/research/saved/${id}`, { method: "DELETE" });
  if (!res.ok) {
    const data = await res.json();
    throw new Error(data.error || "Failed to unsave ad");
  }
}
