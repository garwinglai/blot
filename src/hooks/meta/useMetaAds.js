import useSWR, { preload } from "swr";
import { setDateParams } from "./dateParams";

const fetcher = (url) => fetch(url).then((r) => r.json());

// Single source of truth for the ads SWR key. Shared by the hook and the
// preload helper so a background warm-up hits the exact same cache entry the
// component reads on mount — any drift would silently double-fetch.
function buildAdsUrl(options = {}) {
  const params = new URLSearchParams();
  if (options.adsetId) params.set("adsetId", options.adsetId);
  if (options.campaignId) params.set("campaignId", options.campaignId);
  if (options.status) params.set("status", options.status);
  setDateParams(params, options.datePreset);
  if (options.includeInsights === false) params.set("includeInsights", "false");
  const queryString = params.toString();
  return `/api/ads/meta/ads${queryString ? `?${queryString}` : ""}`;
}

/**
 * Warm the SWR cache for a Meta ads query without rendering the hook. Lets the
 * campaign panel fetch Ads (and Assets — same key) in the background while the
 * user looks at the Campaign view, so switching tabs is instant. Same key as
 * AssetsTab's useMetaAds, so one preload warms both.
 */
export function preloadMetaAds(options = {}) {
  preload(buildAdsUrl(options), fetcher);
}

/**
 * Hook to fetch Meta ads (not AI-generated ads, but actual Meta platform ads)
 * @param {Object} options - Query options
 * @param {string} options.adsetId - Filter by ad set ID
 * @param {string} options.campaignId - Filter by campaign ID
 * @param {string} options.status - Filter by status (e.g., "ACTIVE,PAUSED")
 * @param {string} options.datePreset - Date preset for insights
 * @param {boolean} options.includeInsights - Include performance insights (default: true)
 * @param {number} options.refreshInterval - Poll Meta this often, in ms. 0 (the
 *   default) never polls. Intended for a caller watching something that changes
 *   on Meta's schedule rather than the user's — an ad in review clears when Meta
 *   says so, and nobody should have to click to find out. SWR pauses the poll
 *   while the tab is hidden, and callers are expected to pass 0 again the moment
 *   they stop caring, so this never becomes a background drip.
 * @returns {Object} SWR response with ads
 */
export function useMetaAds(options = {}) {
  const url = buildAdsUrl(options);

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
    refreshInterval: options.refreshInterval || 0,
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
