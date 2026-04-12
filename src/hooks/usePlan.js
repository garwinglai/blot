"use client";

import useSWR from "swr";
import { useCallback } from "react";

const fetcher = (url) =>
  fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Plan fetch failed (${r.status})`);
    return r.json();
  }).then((d) => d.plan);

/**
 * Recursively merge `updates` into `base`, preserving sibling fields inside
 * nested objects. Mirrors the server-side deepMergePlanData in /api/plans/[id]
 * so optimistic updates do not wipe nested fields the user did not touch.
 */
function deepMergePlanData(base, updates) {
  if (base == null || typeof base !== "object" || Array.isArray(base)) return updates;
  if (updates == null || typeof updates !== "object" || Array.isArray(updates)) return updates;
  const result = { ...base };
  for (const [key, value] of Object.entries(updates)) {
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      result[key] &&
      typeof result[key] === "object" &&
      !Array.isArray(result[key])
    ) {
      result[key] = deepMergePlanData(result[key], value);
    } else {
      result[key] = value;
    }
  }
  return result;
}

/**
 * SWR-based hook for fetching and mutating a campaign plan document.
 * @param {string|null} planId
 */
export function usePlan(planId) {
  const { data: plan, error, mutate, isLoading } = useSWR(
    planId ? `/api/plans/${planId}` : null,
    fetcher,
    { revalidateOnFocus: false }
  );

  const updatePlan = useCallback(
    async (updates, { regenerate } = {}) => {
      if (!planId) return null;
      // Optimistic update — deep merge so nested updates like
      // { schedule: { duration_days: 21 } } do not wipe sibling fields.
      const optimistic = plan
        ? { ...plan, plan_data: deepMergePlanData(plan.plan_data || {}, updates) }
        : plan;
      mutate(optimistic, false);

      const body = { plan_data: updates };
      if (regenerate) body.regenerate = regenerate;

      const res = await fetch(`/api/plans/${planId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.plan) {
        // Roll back the optimistic update and surface the error so the caller
        // (e.g. PlanEditApprovalCard) can show the failure instead of falsely
        // claiming the change was applied.
        mutate(plan, false);
        throw new Error(data?.error || `Failed to update plan (${res.status})`);
      }
      mutate(data.plan);
      return data.plan;
    },
    [planId, plan, mutate]
  );

  const approvePlan = useCallback(async () => {
    if (!planId) return null;
    const res = await fetch(`/api/plans/${planId}/approve`, { method: "POST" });
    const data = await res.json();
    if (data.plan) mutate(data.plan);
    return data;
  }, [planId, mutate]);

  const pushToMeta = useCallback(async () => {
    if (!planId) return null;
    const res = await fetch(`/api/plans/${planId}/push`, { method: "POST" });
    const data = await res.json();
    if (data.success) mutate();
    return data;
  }, [planId, mutate]);

  return { plan, isLoading, error, updatePlan, approvePlan, pushToMeta, mutate };
}
