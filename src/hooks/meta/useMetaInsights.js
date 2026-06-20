import useSWR from "swr";
import { setDateParams } from "./dateParams";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook to fetch Meta insights with breakdowns
 * @param {Object} options - Query options
 * @param {string} options.objectId - Campaign, AdSet, Ad, or AdAccount ID
 * @param {string} options.preset - Quick preset: "demographics", "country", "placement", "device", "daily", "account"
 * @param {string} options.breakdowns - Custom breakdowns (e.g., "age,gender")
 * @param {string} options.datePreset - Date range (e.g., "last_30d", "last_7d")
 * @param {string} options.timeIncrement - Time grouping: "1" (daily), "7" (weekly), "monthly"
 * @param {string} options.level - Aggregation level: "campaign", "adset", "ad"
 * @returns {Object} SWR response with insights
 */
export function useMetaInsights(options = {}) {
  const params = new URLSearchParams();

  if (options.objectId) {
    params.set("objectId", options.objectId);
  }
  if (options.preset) {
    params.set("preset", options.preset);
  }
  if (options.breakdowns) {
    params.set("breakdowns", options.breakdowns);
  }
  setDateParams(params, options.datePreset);
  if (options.timeIncrement) {
    params.set("timeIncrement", options.timeIncrement);
  }
  if (options.level) {
    params.set("level", options.level);
  }

  const queryString = params.toString();
  const url = `/api/ads/meta/insights${queryString ? `?${queryString}` : ""}`;

  // Only fetch if we have at least objectId or preset=account
  const shouldFetch = options.objectId || options.preset === "account";

  const { data, error, isLoading, mutate } = useSWR(
    shouldFetch ? url : null,
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 60000,
    }
  );

  return {
    insights: data?.insights || [],
    paging: data?.paging || null,
    summary: data?.summary || null,
    objectId: data?.objectId || null,
    datePreset: data?.datePreset || null,
    isLoading,
    error: error || data?.error,
    mutate,
  };
}

/**
 * Preset hooks for common insight queries
 */

// All breakdown hooks default to "maximum" (all-time) to match the campaign /
// ad set / ad pulls. Callers in the campaign detail flow pass an explicit
// datePreset from the page filter; this default only guards a missing arg.
export function useMetaDemographics(objectId, datePreset = "maximum") {
  return useMetaInsights({ objectId, preset: "demographics", datePreset });
}

export function useMetaCountryBreakdown(objectId, datePreset = "maximum") {
  return useMetaInsights({ objectId, preset: "country", datePreset });
}

export function useMetaRegionBreakdown(objectId, datePreset = "maximum") {
  return useMetaInsights({ objectId, breakdowns: "region", datePreset });
}
