"use client";

import useSWR, { preload } from "swr";

export const BILLING_STATUS_KEY = "billing-status";

const fetchBillingStatus = async () => {
  const res = await fetch("/api/billing/status");
  if (!res.ok) throw new Error(`Billing status failed (${res.status})`);
  return res.json();
};

/**
 * Credits, plan and subscription state — the one cache both surfaces read.
 *
 * ⚠️ THERE WERE TWO UNCACHED COPIES OF THIS AND THEY WERE THE SLOWEST CLICKS IN
 * THE APP. The usage popover fetched `/api/billing/status` on EVERY open, and the
 * billing panel fetched it again on every mount behind a full-page loader —
 * neither through SWR, so neither could see the other's answer or its own from a
 * minute ago. And the route is not cheap: it authenticates, reads the DB, then
 * calls `stripe.subscriptions.retrieve` and sometimes
 * `stripe.subscriptionSchedules.retrieve` before a final rpc. Two sequential
 * Stripe round trips, on the click, twice over.
 *
 * One key fixes both. The second surface opens on the first one's answer, and
 * re-opening either paints the last known numbers immediately while a
 * revalidation runs behind them.
 *
 * ⚠️ IT REVALIDATES ON EVERY MOUNT, DELIBERATELY. Credits move whenever Blot
 * generates anything, so this is stale-while-revalidate and not a cache that
 * goes quiet: the numbers show instantly and correct themselves a beat later.
 * `keepPreviousData` is what stops that correction from blanking the panel.
 */
export function useBillingStatus({ enabled = true } = {}) {
  const { data, error, isLoading, isValidating, mutate } = useSWR(
    // ⚠️ A null KEY IS "DO NOT FETCH YET", AND THE RAIL NEEDS IT. The usage meter
    // is mounted on every page load but nobody is looking at it, and this route
    // calls Stripe — so an unconditional fetch here would move a Stripe round
    // trip onto the critical path of every page load to save a click later. It
    // switches on when the pointer reaches the row, which is early enough.
    enabled ? BILLING_STATUS_KEY : null,
    fetchBillingStatus,
    {
      revalidateOnFocus: false,
      keepPreviousData: true,
      // Long enough that opening the popover and then the billing panel is one
      // request, short enough that a generation's spend shows up when someone
      // goes looking for it.
      dedupingInterval: 15_000,
    },
  );

  return {
    status: data ?? null,
    // Only true with nothing to show. A refresh over existing numbers is
    // `isValidating`, which callers use to dim rather than to blank.
    isLoading: isLoading && !data,
    isRefreshing: isValidating && !!data,
    error,
    refresh: mutate,
  };
}

/** Warm the cache before anything renders it (rail hover, post-checkout). */
export function preloadBillingStatus() {
  return preload(BILLING_STATUS_KEY, fetchBillingStatus);
}

export default useBillingStatus;
