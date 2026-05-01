"use client";

import { useCallback, useState } from "react";

/**
 * useV5Analyzer(metaCampaignId)
 *
 * Manual trigger for /api/campaigns/[id]/analyzer. NOT SWR-driven — the
 * analyzer runs on the daily cron and writes findings/recommendations to
 * the DB, so we don't want every plan view to re-fire it on mount. Click-
 * driven only.
 *
 * Returns: { result, isRunning, error, run() }
 */
export function useV5Analyzer(metaCampaignId) {
  const [result, setResult] = useState(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState(null);

  const run = useCallback(async () => {
    if (!metaCampaignId) return null;
    setIsRunning(true);
    setError(null);
    try {
      const res = await fetch(`/api/campaigns/${metaCampaignId}/analyzer`, { method: "POST" });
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
  }, [metaCampaignId]);

  return { result, isRunning, error, run };
}
