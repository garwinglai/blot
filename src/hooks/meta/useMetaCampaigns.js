import useSWR from "swr";
import { setDateParams } from "./dateParams";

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
  setDateParams(params, options.datePreset);

  const queryString = params.toString();
  const url = options.adAccountId
    ? `/api/ads/meta/campaigns${queryString ? `?${queryString}` : ""}`
    : null;

  // ⚠️ Revalidate on focus. This backs on/off switches that people also flip in
  // Ads Manager, so tabbing back must re-ask Meta or the switch shows stale state.
  // Throttled to 30s (SWR default is 5s) because a campaign page holds several of
  // these keys and alt-tabbing should not burn Meta's rate limit.
  // 15s dedupe plus keepPreviousData makes re-opening the Campaigns panel instant:
  // the last list paints on the first frame while Meta is re-asked behind it.
  // SWR already refetches on a key change, so a dedupe of 0 only adds a Meta call
  // on every open.
  const { data, error, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: true,
    focusThrottleInterval: 30_000,
    revalidateOnReconnect: true,
    dedupingInterval: 15_000,
    keepPreviousData: true,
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

  setDateParams(params, options.datePreset);

  const queryString = params.toString();
  const url = campaignId
    ? `/api/ads/meta/campaigns/${campaignId}${queryString ? `?${queryString}` : ""}`
    : null;

  // ⚠️ Revalidate on focus. This backs on/off switches that people also flip in
  // Ads Manager, so tabbing back must re-ask Meta or the switch shows stale state.
  // Throttled to 30s (SWR default is 5s) because a campaign page holds several of
  // these keys and alt-tabbing should not burn Meta's rate limit.
  const { data, error, isLoading, mutate } = useSWR(url, fetcher, {
    revalidateOnFocus: true,
    focusThrottleInterval: 30_000,
    revalidateOnReconnect: true,
    dedupingInterval: 0,
    revalidateIfStale: true,
  });

  return {
    campaign: data?.campaign || null,
    accountStatus: data?.accountStatus || null,
    fetchedAt: data?.fetchedAt || null,
    isLoading,
    error: error || data?.error,
    mutate,
  };
}
