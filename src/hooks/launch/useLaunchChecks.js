"use client";

import useSWR from "swr";
import { useCallback, useMemo } from "react";

/**
 * useLaunchChecks(planId)
 *
 * SWR-backed reader for /api/launch-checks/:planId. The endpoint returns
 * only hard, blocking gates. Exposes the gate array + allHardGatesPassed
 * plus a refresh() action for the manual-refresh button in the UI.
 *
 * Skips fetch on non-UUID planId (matches the rest of the plan hooks).
 *
 * ⚠️ PASS planVersion (the plan's updated_at) OR THE PAGE SHOWS A STALE ANSWER.
 * These gates are derived from the plan, so editing the plan invalidates every
 * one of them. Keyed on planId alone, SWR had a cached payload for that key and
 * did what it is designed to do: render the OLD gates instantly, revalidate in
 * the background, then swap. Changing the conversion event and walking to Review
 * therefore showed the previous event sitting there, motionless, for as long as
 * the re-check took (it reads 28 days of pixel history, several seconds) and
 * then blinked to the new one — with no loading state, because isLoading is
 * false whenever a cached value exists. Folding the version into the key makes
 * an edited plan a genuinely new key: no cache, isLoading true, skeleton shown.
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v) => typeof v === "string" && UUID_PATTERN.test(v);

async function fetchChecks(planId) {
  const res = await fetch(`/api/launch-checks/${encodeURIComponent(planId)}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error || `Launch checks fetch failed (${res.status})`);
  }
  return res.json();
}

export function useLaunchChecks(planId, planVersion = null) {
  const validId = isUuid(planId) ? planId : null;
  // revalidateOnFocus picks up changes made in another tab (e.g. user
  // connects Meta in Settings then comes back). Short dedupe lets manual
  // refresh + revalidate-on-mount actually re-hit the server while still
  // avoiding a thundering herd on first paint.
  const { data, error, isLoading, isValidating, mutate } = useSWR(
    validId ? ["launch-checks", validId, planVersion || ""] : null,
    () => fetchChecks(validId),
    {
      revalidateOnFocus: true,
      revalidateOnMount: true,
      revalidateIfStale: true,
      dedupingInterval: 2_000,
    },
  );

  const gates = useMemo(() => data?.gates || [], [data?.gates]);
  const failingGates = useMemo(() => gates.filter((g) => !g.ok), [gates]);
  // Non-blocking findings (pixel blind spot, Instagram identity, the landing page).
  // Deliberately separate from gates so nothing that merely warns can end up gating the
  // launch button. `verified` is the other half: what Blot checked and found fine, which
  // is the only trace a passing check leaves anywhere.
  const advisories = useMemo(() => data?.advisories || [], [data?.advisories]);
  const verified = useMemo(() => data?.verified || [], [data?.verified]);

  const refresh = useCallback(async () => {
    // Call with no args: triggers a revalidation while keeping the cached
    // payload visible. Passing `undefined` as the first arg would wipe the
    // cache mid-flight and make every gate row blink.
    await mutate();
  }, [mutate]);

  return {
    gates,
    failingGates,
    advisories,
    verified,
    allHardGatesPassed: data?.allHardGatesPassed ?? false,
    isLoading: !!isLoading,
    isValidating: !!isValidating,
    error: error || null,
    generated_at: data?.generated_at || null,
    refresh,
  };
}
