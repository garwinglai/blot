import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook to fetch Meta ad sets
 * @param {Object} options - Query options
 * @param {string} options.campaignId - Filter by campaign ID
 * @param {string} options.status - Filter by status (e.g., "ACTIVE,PAUSED")
 * @param {string} options.datePreset - Date preset for insights
 * @param {boolean} options.includeInsights - Include performance insights (default: true)
 * @returns {Object} SWR response with ad sets
 */
export function useMetaAdSets(options = {}) {
  const params = new URLSearchParams();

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
  const url = `/api/ads/meta/adsets${queryString ? `?${queryString}` : ""}`;

  const { data, error, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 0,
    revalidateIfStale: true,
  });

  return {
    adsets: data?.adsets || [],
    count: data?.count || 0,
    campaignId: data?.campaignId || null,
    isLoading,
    error: error || data?.error,
    mutate,
  };
}

/**
 * Hook to fetch a single Meta ad set by ID
 * @param {string} adsetId - Ad Set ID
 * @returns {Object} SWR response with ad set (includes targeting details)
 */
export function useMetaAdSet(adsetId) {
  const { data, error, isLoading, mutate } = useSWR(
    adsetId ? `/api/ads/meta/adsets/${adsetId}` : null,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 60000,
    }
  );

  return {
    adset: data?.adset || null,
    isLoading,
    error: error || data?.error,
    mutate,
  };
}
