"use client";

import useSWR from "swr";
import { useCallback } from "react";

const fetcher = (url) =>
  fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Plan fetch failed (${r.status})`);
    return r.json();
  }).then((d) => d.plan);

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
      // Optimistic update
      const optimistic = plan ? { ...plan, plan_data: { ...plan.plan_data, ...updates } } : plan;
      mutate(optimistic, false);

      const body = { plan_data: updates };
      if (regenerate) body.regenerate = regenerate;

      const res = await fetch(`/api/plans/${planId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      mutate(data.plan || optimistic);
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
