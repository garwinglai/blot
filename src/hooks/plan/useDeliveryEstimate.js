"use client";

import useSWR from "swr";

/**
 * Meta's audience estimate for one draft ad set.
 *
 * Keyed on the ad set's TARGETING, not just its index, so editing the region or
 * the age range refetches while a change to the budget (which Meta's audience
 * estimate does not depend on) does not. Refetch on focus is off: the number
 * moves when the targeting moves, and a stale-window refresh is noise.
 *
 * A failure is not an error state here. The rail shows Blot's own read and says
 * Meta's is unavailable, because an estimate must never block a form.
 */
const fetcher = (url) => fetch(url).then((r) => r.json());

export function useDeliveryEstimate(planId, adSetIndex, targeting) {
  const key = planId != null && adSetIndex != null
    ? [`/api/plans/${planId}/estimate?adset=${adSetIndex}`, JSON.stringify(targeting ?? null)]
    : null;

  const { data, isLoading } = useSWR(key, ([url]) => fetcher(url), {
    revalidateOnFocus: false,
    keepPreviousData: true,
    dedupingInterval: 15000,
  });

  return {
    estimate: data?.estimate ?? null,
    missing: data?.missing ?? null,
    isLoading,
  };
}
