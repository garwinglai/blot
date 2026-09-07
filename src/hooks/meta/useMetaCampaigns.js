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

  // ⚠️ REVALIDATE ON FOCUS. This backs on/off switches, and Blot is not the only
  // thing that moves them: people pause a campaign in Ads Manager, tab back
  // here, and the switch was still showing what Meta said before they left,
  // offering to resume something that is already running. Focus is the exact
  // moment that stale answer becomes visible, so it is the moment to re-ask.
  // Throttled to 30s (SWR defaults to 5s) because a campaign page holds several
  // of these keys at once and alt-tabbing is no reason to spend a burst of
  // Meta's rate limit.
  // ⚠️ dedupingInterval WAS 0, WHICH MEANT EVERY OPEN WENT TO META. The comment
  // said "always fetch fresh data when URL changes" — but SWR already refetches
  // on a key change; zero only removed the dedupe WITHIN a key, so re-opening the
  // Campaigns panel put a live Meta Graph call in front of the list every single
  // time, and several hooks on a campaign page share one key.
  //
  // 15s of dedupe plus keepPreviousData is what makes re-opening instant: the
  // list you were looking at paints on the first frame and Meta is re-asked
  // behind it. Focus revalidation (the reason this hook exists — someone pausing
  // a campaign in Ads Manager) is untouched and still throttled to 30s.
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

  // ⚠️ REVALIDATE ON FOCUS. This backs on/off switches, and Blot is not the only
  // thing that moves them: people pause a campaign in Ads Manager, tab back
  // here, and the switch was still showing what Meta said before they left,
  // offering to resume something that is already running. Focus is the exact
  // moment that stale answer becomes visible, so it is the moment to re-ask.
  // Throttled to 30s (SWR defaults to 5s) because a campaign page holds several
  // of these keys at once and alt-tabbing is no reason to spend a burst of
  // Meta's rate limit.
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
    isLoading,
    error: error || data?.error,
    mutate,
  };
}
