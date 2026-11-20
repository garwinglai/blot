import useSWR, { preload } from "swr";
import { setDateParams } from "./dateParams";

const fetcher = (url) => fetch(url).then((r) => r.json());

// A follower reads what the owner of the key fetched. See the `follow` option on the hook below.
const FOLLOW = { revalidateIfStale: false, revalidateOnFocus: false, revalidateOnReconnect: false };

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
 * The SWR key, or null when the caller asked to be scoped and has no scope yet.
 *
 * ⚠️ THIS IS WHY THE KEY CAN BE NULL. `/api/ads/meta/ads` with neither adsetId
 * nor campaignId falls back to EVERY ad in the ad account. So a caller that
 * passes `campaignId: null` — a draft, or the Plan view of a launched campaign —
 * used to silently read the whole account: the header chip reported "2 of 9 ads
 * in review" on a campaign that has two. Every caller passes one of these keys
 * meaning "this campaign", so a falsy value means "nothing to read yet", never
 * "read everything".
 *
 * A caller that genuinely wants the account passes NEITHER key, and still does.
 */
function adsKey(options = {}) {
  const wantsScope = "campaignId" in options || "adsetId" in options;
  if (wantsScope && !options.campaignId && !options.adsetId) return null;
  return buildAdsUrl(options);
}

/**
 * Warm the SWR cache for a Meta ads query without rendering the hook. Lets the
 * campaign panel fetch Ads (and Assets — same key) in the background while the
 * user looks at the Campaign view, so switching tabs is instant. Same key as
 * AssetsTab's useMetaAds, so one preload warms both.
 */
export function preloadMetaAds(options = {}) {
  const key = adsKey(options);
  if (key) preload(key, fetcher);
}

/**
 * Hook to fetch Meta ads (not AI-generated ads, but actual Meta platform ads)
 * @param {Object} options - Query options
 * @param {string} options.adsetId - Filter by ad set ID
 * @param {string} options.campaignId - Filter by campaign ID
 * @param {string} options.status - Filter by status (e.g., "ACTIVE,PAUSED")
 * @param {string} options.datePreset - Date preset for insights
 * @param {boolean} options.includeInsights - Include performance insights (default: true)
 * @param {boolean} options.follow - Read the cache only, never ask Meta on
 *   mount, focus or reconnect. For the campaign page's tabs: useCampaignMetaNumbers
 *   owns the asking, so every level comes from the same moment. A tab that asked
 *   on its own mount showed an ad set total minutes older than its ads (3 vs 6
 *   impressions on a launch, 2026-11-19). Still fetches when nothing is cached.
 * @param {number} options.refreshInterval - Poll Meta this often, in ms. 0 (the
 *   default) never polls. For state that changes on Meta's schedule, like an ad
 *   in review. SWR pauses the poll while the tab is hidden. Callers pass 0 again
 *   once they stop watching, so this never becomes a background drip.
 * @returns {Object} SWR response with ads
 */
export function useMetaAds(options = {}) {
  const url = adsKey(options);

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
    refreshInterval: options.refreshInterval || 0,
    ...(options.follow ? FOLLOW : {}),
  });

  return {
    ads: data?.ads || [],
    count: data?.count || 0,
    adsetId: data?.adsetId || null,
    campaignId: data?.campaignId || null,
    fetchedAt: data?.fetchedAt || null,
    isLoading,
    error: error || data?.error,
    mutate,
  };
}

