"use client";

import { useEffect } from "react";
import useSWR from "swr";

const KEY = "/api/tutorial/meta-summary";

/**
 * ⚠️ `connected: false` means "no answer yet", not "no pixel". This shape is
 * also returned while the request is in flight and when it fails, so it is not
 * grounds for telling somebody their pixel is missing.
 */
const EMPTY = { connected: false, pixelName: null, campaignCount: null, campaigns: [] };

const fetcher = async (url) => {
  const res = await fetch(url);
  if (!res.ok) return EMPTY;
  return res.json();
};

/**
 * What Blot found on the ad account: the pixel, and how many campaigns exist.
 *
 * ⚠️ Fetched once. This is a Meta API call inside a transcript that re-renders
 * on every tutorial write, so focus and reconnect revalidation are both off.
 *
 * ⚠️ Except when the pixel changes. The `meta` step completes on
 * `ad_account_id` alone, so the `choose` step (and this fetch) can become
 * current while the pixel selector is still open on top of it, caching a "no
 * pixel" answer for the full deduping interval. `meta-pixels-updated` is the
 * existing signal for that write (see PixelSelectorModal and
 * useIntegrationActions), so listening to it costs one extra call only when the
 * pixel actually changes.
 *
 * @param {boolean} enabled false keeps the key null so nothing is requested.
 */
export function useMetaSummary(enabled) {
  const { data, mutate } = useSWR(enabled ? KEY : null, fetcher, {
    revalidateOnFocus: false,
    revalidateOnReconnect: false,
    dedupingInterval: 300000,
  });

  useEffect(() => {
    if (!enabled) return undefined;
    // Bound mutate with no argument: refetch and replace, rather than patching a
    // guess in. The route is the only thing that knows what Meta says.
    const reread = () => { mutate(); };
    window.addEventListener("meta-pixels-updated", reread);
    return () => window.removeEventListener("meta-pixels-updated", reread);
  }, [enabled, mutate]);

  return data || EMPTY;
}
