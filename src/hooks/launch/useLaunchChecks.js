"use client";

import useSWR from "swr";
import { useCallback, useMemo } from "react";

/**
 * useLaunchChecks(planId)
 *
 * SWR-backed reader for /api/launch-checks/:planId. Returns the gate
 * array + derived booleans (allHardGatesPassed, hasSoftWarnings) plus
 * a refresh() action for the manual-refresh button in the UI.
 *
 * Skips fetch on non-UUID planId (matches the rest of the plan hooks).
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

export function useLaunchChecks(planId) {
  const validId = isUuid(planId) ? planId : null;
  const { data, error, isLoading, mutate } = useSWR(
    validId ? ["launch-checks", validId] : null,
    () => fetchChecks(validId),
    { revalidateOnFocus: false, dedupingInterval: 30_000 },
  );

  const gates = useMemo(() => data?.gates || [], [data?.gates]);
  const hardGates = useMemo(() => gates.filter((g) => g.severity === "hard"), [gates]);
  const softGates = useMemo(() => gates.filter((g) => g.severity === "soft"), [gates]);
  const failingHardGates = useMemo(() => hardGates.filter((g) => !g.ok), [hardGates]);
  const failingSoftGates = useMemo(() => softGates.filter((g) => !g.ok), [softGates]);

  const refresh = useCallback(async () => {
    await mutate();
  }, [mutate]);

  return {
    gates,
    hardGates,
    softGates,
    failingHardGates,
    failingSoftGates,
    allHardGatesPassed: data?.allHardGatesPassed ?? false,
    hasSoftWarnings: data?.hasSoftWarnings ?? false,
    isLoading: !!isLoading,
    error: error || null,
    generated_at: data?.generated_at || null,
    refresh,
  };
}
