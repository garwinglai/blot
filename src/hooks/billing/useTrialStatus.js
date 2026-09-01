"use client";

import useSWR from "swr";

const fetcher = (url) =>
  fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Trial status failed (${r.status})`);
    return r.json();
  });

/**
 * The trial clock, shared by every surface that shows or enforces it: the
 * floating countdown pill, the billing panel banner, the out-of-credits modal,
 * and the chat composer's pre-send block.
 *
 * ⚠️ ONE HOOK FOR THE COUNTDOWN AND THE GATE, ON PURPOSE. The composer needs to
 * refuse a send the instant the trial is over, and a fetch at that moment would
 * put a round-trip in front of every message anyone ever types. Because the pill
 * is already holding this value for display, the gate reads it for free — no
 * added latency, and the popup opens before the message leaves the box.
 *
 * ⚠️ IT IS NOT THE ENFORCEMENT. spendGate on the server is. This can be stale by
 * up to a minute, or absent entirely on a failed fetch, and both cases must fall
 * through to sending — a client that guesses "expired" wrongly locks out a paying
 * customer, which is far worse than one wasted request that the server refuses.
 *
 * Refreshes every 60s and on focus: the value changes once a day, so this is
 * about catching the rollover and a fresh subscription, not about precision.
 */
export function useTrialStatus() {
  const { data, error, mutate } = useSWR("/api/billing/trial", fetcher, {
    refreshInterval: 60000,
    revalidateOnFocus: true,
    shouldRetryOnError: false,
  });

  return {
    // `onTrial` is false for subscribers AND for anyone we could not read, so
    // every UI below hides itself rather than inventing a countdown.
    onTrial: data?.onTrial ?? false,
    expired: data?.expired ?? false,
    daysLeft: data?.daysLeft ?? null,
    endsAt: data?.endsAt ?? null,
    trialDays: data?.trialDays ?? null,
    isLoading: !data && !error,
    refresh: mutate,
  };
}

export default useTrialStatus;
