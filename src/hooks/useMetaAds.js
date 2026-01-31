import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook to fetch Meta ads (not AI-generated ads, but actual Meta platform ads)
 * @param {Object} options - Query options
 * @param {string} options.adsetId - Filter by ad set ID
 * @param {string} options.campaignId - Filter by campaign ID
 * @param {string} options.status - Filter by status (e.g., "ACTIVE,PAUSED")
 * @param {string} options.datePreset - Date preset for insights
 * @param {boolean} options.includeInsights - Include performance insights (default: true)
 * @returns {Object} SWR response with ads
 */
export function useMetaAds(options = {}) {
  const params = new URLSearchParams();

  if (options.adsetId) {
    params.set("adsetId", options.adsetId);
  }
  if (options.campaignId) {
    params.set("campaignId", options.campaignId);
  }
  if (options.status) {
    params.set("status", options.status);
  }
  if (options.datePreset) {
    params.set("datePreset", options.datePreset);
  }
  if (options.includeInsights === false) {
    params.set("includeInsights", "false");
  }

  const queryString = params.toString();
  const url = `/api/ads/meta/ads${queryString ? `?${queryString}` : ""}`;

  const { data, error, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 0,
    revalidateIfStale: true,
  });

  return {
    ads: data?.ads || [],
    count: data?.count || 0,
    adsetId: data?.adsetId || null,
    campaignId: data?.campaignId || null,
    isLoading,
    error: error || data?.error,
    mutate,
  };
}

/**
 * Hook to fetch a single Meta ad by ID (includes full creative details)
 * @param {string} adId - Ad ID
 * @returns {Object} SWR response with ad
 */
export function useMetaAd(adId) {
  const { data, error, isLoading, mutate } = useSWR(
    adId ? `/api/ads/meta/ads/${adId}` : null,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 60000,
    }
  );

  return {
    ad: data?.ad || null,
    isLoading,
    error: error || data?.error,
    mutate,
  };
}
