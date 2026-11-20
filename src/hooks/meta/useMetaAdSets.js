import useSWR from "swr";
import { setDateParams } from "./dateParams";

const fetcher = (url) => fetch(url).then((r) => r.json());

// A follower reads what the owner of the key fetched. See the `follow` option on the hook below.
const FOLLOW = { revalidateIfStale: false, revalidateOnFocus: false, revalidateOnReconnect: false };

// Single source of truth for the ad-sets SWR key. useCampaignMetaNumbers and the
// tabs that `follow` it must build the exact same key or the tab fetches alone.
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
 * Hook to fetch Meta ad sets
 * @param {Object} options - Query options
 * @param {string} options.campaignId - Filter by campaign ID
 * @param {string} options.status - Filter by status (e.g., "ACTIVE,PAUSED")
 * @param {string} options.datePreset - Date preset for insights
 * @param {boolean} options.includeInsights - Include performance insights (default: true)
 * @param {boolean} options.follow - Read the cache only, never ask Meta on
 *   mount, focus or reconnect. For the campaign page's tabs: useCampaignMetaNumbers
 *   owns the asking, so every level comes from the same moment. A tab that asked
 *   on its own mount showed an ad set total minutes older than its ads (3 vs 6
 *   impressions on a launch, 2026-11-19). Still fetches when nothing is cached.
 * @returns {Object} SWR response with ad sets
 */
export function useMetaAdSets(options = {}) {
  // A caller that names a campaign but has none yet (a draft) reads nothing,
  // never the whole ad account. Same rule as useMetaAds' adsKey.
  const url = "campaignId" in options && !options.campaignId ? null : buildAdSetsUrl(options);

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
    ...(options.follow ? FOLLOW : {}),
  });

  return {
    adsets: data?.adsets || [],
    count: data?.count || 0,
    campaignId: data?.campaignId || null,
    fetchedAt: data?.fetchedAt || null,
    isLoading,
    error: error || data?.error,
    mutate,
  };
}

