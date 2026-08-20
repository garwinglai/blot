import useSWR, { preload } from "swr";
import { setDateParams } from "./dateParams";

const fetcher = (url) => fetch(url).then((r) => r.json());

// Single source of truth for the ad-sets SWR key. Shared by the hook and the
// preload helper so a background warm-up hits the exact cache entry the
// component reads on mount.
function buildAdSetsUrl(options = {}) {
  const params = new URLSearchParams();
  if (options.campaignId) params.set("campaignId", options.campaignId);
  if (options.status) params.set("status", options.status);
  setDateParams(params, options.datePreset);
  if (options.includeInsights === false) params.set("includeInsights", "false");
  const queryString = params.toString();
  return `/api/ads/meta/adsets${queryString ? `?${queryString}` : ""}`;
}

/**
 * Warm the SWR cache for a Meta ad-sets query without rendering the hook, so
 * the campaign panel can fetch Ad Sets in the background while the user looks
 * at the Campaign view.
 */
export function preloadMetaAdSets(options = {}) {
  preload(buildAdSetsUrl(options), fetcher);
}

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
  const url = buildAdSetsUrl(options);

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
