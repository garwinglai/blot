"use client";

import useSWR from "swr";
import { useCallback, useState } from "react";
import { campaignPlanKey } from "./campaignPlanKey";

const fetcher = (url) =>
  fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Plan fetch failed (${r.status})`);
    return r.json();
  });

/**
 * useCampaignPlan(metaCampaignId)
 *
 * Returns the plan row (or null) for an existing Meta campaign + an
 * `analyze()` action that triggers retrofit generation. Used by the
 * Overview Summary and the Plan tab to render empty/loading/analyzed
 * states without parsing JSONB on every render.
 */
export function useCampaignPlan(metaCampaignId) {
  const { data, error, isLoading, mutate } = useSWR(
    campaignPlanKey(metaCampaignId),
    fetcher,
    { revalidateOnFocus: false }
  );

  const plan = data?.plan ?? null;

  // Local "analyzing" state so the UI flips to the loading view the moment
  // the user clicks Analyze, even before the SWR refetch lands.
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState(null);

  const analyze = useCallback(async () => {
    if (!metaCampaignId) return null;
    setIsAnalyzing(true);
    setAnalyzeError(null);
    try {
      const res = await fetch(`/api/campaigns/${metaCampaignId}/analyze`, {
        method: "POST",
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(body?.error || `Analyze failed (${res.status})`);
      }
      await mutate({ plan: body.plan }, { revalidate: false });
      return body.plan;
    } catch (err) {
      setAnalyzeError(err.message);
      // Fall back to revalidating in case the row landed in a useful state
      // (e.g., 'failed' with an error message stored).
      await mutate();
      throw err;
    } finally {
      setIsAnalyzing(false);
    }
  }, [metaCampaignId, mutate]);

  return {
    plan,
    isLoading,
    error,
    analyze,
    isAnalyzing: isAnalyzing || plan?.analysis_state === "analyzing",
    analyzeError,
    mutate,
  };
}
