"use client";

import { useCallback, useState } from "react";

/**
 * useV5Analyzer({ metaCampaignId, planId })
 *
 * Manual trigger for /api/campaigns/[id]/analyzer. NOT SWR-driven — the
 * analyzer runs on the daily cron and writes findings/recommendations to
 * the DB, so we don't want every plan view to re-fire it on mount. Click-
 * driven only.
 *
 * Routing: when metaCampaignId exists (post-push), uses it as the path
 * param. When only planId exists (pre-push), passes ?plan_id=<uuid> and
 * uses a sentinel path segment.
 *
 * run({ inject: "hook_failure" }) hits the route in synthetic mode —
 * deterministic firing path with no DB writes.
 *
 * Returns: { result, isRunning, error, run(opts?) }
 */
export function useV5Analyzer({ metaCampaignId, planId } = {}) {
  const [result, setResult] = useState(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState(null);

  const run = useCallback(async (opts = {}) => {
    if (!metaCampaignId && !planId) return null;
    setIsRunning(true);
    setError(null);
    try {
      const pathId = metaCampaignId || "by-plan";
      const qs = new URLSearchParams();
      if (!metaCampaignId && planId) qs.set("plan_id", planId);
      if (opts.inject) qs.set("inject", opts.inject);
      const url = `/api/campaigns/${encodeURIComponent(pathId)}/analyzer${qs.toString() ? `?${qs}` : ""}`;
      const res = await fetch(url, { method: "POST" });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || `Analyzer failed (${res.status})`);
      setResult(json);
      return json;
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setIsRunning(false);
    }
  }, [metaCampaignId, planId]);

  return { result, isRunning, error, run };
}
