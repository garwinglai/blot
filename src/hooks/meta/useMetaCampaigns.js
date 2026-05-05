import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook to fetch Meta campaigns for the user's ad account
 * @param {Object} options - Query options
 * @param {string} options.adAccountId - Specific ad account ID to fetch campaigns for
 * @param {string} options.status - Filter by status (e.g., "ACTIVE,PAUSED")
 * @param {string|Object} options.datePreset - Date preset or custom range { start, end }
 * @returns {Object} SWR response with campaigns
 */
export function useMetaCampaigns(options = {}) {
  const params = new URLSearchParams();

  if (options.adAccountId) {
    params.set("adAccountId", options.adAccountId);
  }
  if (options.status) {
    params.set("status", options.status);
  }
  if (options.datePreset) {
    if (typeof options.datePreset === "object") {
      // Custom date range
      params.set("since", options.datePreset.start);
      params.set("until", options.datePreset.end);
    } else {
      params.set("datePreset", options.datePreset);
    }
  }

  const queryString = params.toString();
  const url = options.adAccountId
    ? `/api/ads/meta/campaigns${queryString ? `?${queryString}` : ""}`
    : null;

  const { data, error, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 0, // Always fetch fresh data when URL changes
    revalidateIfStale: true,
  });

  return {
    campaigns: data?.campaigns || [],
    count: data?.count || 0,
    adAccountId: data?.adAccountId || null,
    adAccountName: data?.adAccountName || null,
    accountStatus: data?.accountStatus || null,
    isLoading,
    error: error || data?.error,
    mutate,
  };
}

/**
 * Hook to fetch a single Meta campaign by ID
 * @param {string} campaignId - Campaign ID
 * @param {Object} options - Query options
 * @param {string} options.datePreset - Date preset for insights
 * @returns {Object} SWR response with campaign
 */
export function useMetaCampaign(campaignId, options = {}) {
  const params = new URLSearchParams();
  
  if (options.datePreset) {
    params.set("datePreset", options.datePreset);
  }
  
  const queryString = params.toString();
  const url = campaignId 
    ? `/api/ads/meta/campaigns/${campaignId}${queryString ? `?${queryString}` : ""}`
    : null;

  const { data, error, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 0,
    revalidateIfStale: true,
  });

  return {
    campaign: data?.campaign || null,
    accountStatus: data?.accountStatus || null,
    isLoading,
    error: error || data?.error,
    mutate,
  };
}
