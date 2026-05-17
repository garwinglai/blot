"use client";

import useSWR, { mutate as globalMutate } from "swr";
import { useCallback } from "react";

const fetcher = (url) =>
  fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Creatives fetch failed (${r.status})`);
    return r.json();
  });

/**
 * useCreatives(planId)
 *
 * Loads angle experiments + assigned generated_ads for a plan and exposes
 * assign / unassign mutations that keep the SWR cache in sync. Used by the
 * Creatives step (post-approve, pre-launch).
 */
export function useCreatives(planId) {
  const key = planId ? `/api/plans/${planId}/creatives` : null;
  const { data, error, isLoading, mutate } = useSWR(key, fetcher, {
    revalidateOnFocus: false,
  });

  const experiments = data?.experiments || [];
  const generatedAds = data?.generatedAds || [];

  // Server drops plan.status from creatives_approved → approved when
  // creatives change. Bump every active plan SWR cache (the campaign-plan
  // hook keys are /api/campaigns/:id/plan) so the wizard footer's button
  // label flips immediately, without waiting for revalidate-on-focus.
  const refreshPlanCache = useCallback(() => {
    if (!planId) return;
    globalMutate(
      (key) => typeof key === "string" && key.startsWith("/api/campaigns/") && key.endsWith("/plan"),
      undefined,
      { revalidate: true },
    );
  }, [planId]);

  const assign = useCallback(
    async ({ experimentId, adSetIdLocal, assetId, imageUrl }) => {
      if (!planId) return null;
      const res = await fetch(`/api/plans/${planId}/creatives`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ experimentId, adSetIdLocal, assetId, imageUrl }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `Assign failed (${res.status})`);
      await mutate();
      refreshPlanCache();
      return body.generatedAd;
    },
    [planId, mutate, refreshPlanCache]
  );

  const unassign = useCallback(
    async (generatedAdId) => {
      if (!planId || !generatedAdId) return null;
      const res = await fetch(`/api/plans/${planId}/creatives/${generatedAdId}`, {
        method: "DELETE",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || `Remove failed (${res.status})`);
      await mutate();
      refreshPlanCache();
      return body;
    },
    [planId, mutate, refreshPlanCache]
  );

  return { experiments, generatedAds, isLoading, error, mutate, assign, unassign };
}
