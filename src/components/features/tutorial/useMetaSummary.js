"use client";

import { useEffect } from "react";
import useSWR from "swr";

const KEY = "/api/tutorial/meta-summary";

/**
 * ⚠️ `connected: false` IS "NO ANSWER", NOT "NO PIXEL". Every caller must read it
 * before making a claim about the account — see the pixel line in
 * TutorialStepBlock. This shape is returned while the request is in flight and
 * when it fails, and neither is grounds for telling somebody their pixel is
 * missing.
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
 * ⚠️ FETCHED ONCE, DELIBERATELY. This is a Meta API call behind an answer that
 * changes about once in an account's life, and it is rendered inside a
 * transcript that re-renders on every tutorial write. Focus revalidation and
 * reconnect revalidation are both off for the same reason.
 *
 * ⚠️ EXCEPT WHEN THE PIXEL CHANGES, WHICH IS A REAL RACE AND NOT A REFRESH. The
 * `meta` step completes on `ad_account_id` alone (isStepDone), so the campaigns
 * step becomes current — and this fires — while the pixel selector is STILL OPEN
 * on top of it. The owner then picks a pixel into a summary that was already
 * cached saying they had none, held for the full deduping interval and never
 * revalidated, so the walkthrough told people with a working pixel to go set one
 * up. `meta-pixels-updated` is the existing signal for exactly this write (see
 * PixelSelectorModal and useIntegrationActions); listening to it costs one call
 * on a real change and nothing at all otherwise.
 *
 * @param {boolean} enabled false keeps the key null so nothing is requested at
 *   all — the tutorial only asks once it has actually reached the campaigns step.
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
