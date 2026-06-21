"use client";

import { useEffect, useState } from "react";

/**
 * Report state + side effects, lifted out of ReportTab so the parent can render
 * the window filter + Reanalyze controls in the tabs row while ReportTab renders
 * the body. `enabled` gates the effects so they only run while the Report tab is
 * actually showing (the hook is always called, per the rules of hooks).
 *
 * Returns the canonical run controls (running/error/runReport) and the window
 * filter state (deterministic re-scope: scoped/scoping/scopeEmpty/scopeError).
 */
export function useCampaignReport({ campaignId, health, onRefresh, enabled }) {
  const [running, setRunning] = useState(false);
  const [error, setError] = useState(null);

  const [timeWindow, setTimeWindow] = useState("maximum");
  const [scoped, setScoped] = useState(null);
  const [scoping, setScoping] = useState(false);
  const [scopeEmpty, setScopeEmpty] = useState(false); // window had no delivery
  const [scopeError, setScopeError] = useState(null); // a real failure (not "no data")

  async function runReport() {
    if (!campaignId) return;
    setRunning(true);
    setError(null);
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/report`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Analysis failed");
      if (data.ok === false && data.error) setError(data.error);
      await onRefresh?.();
    } catch (e) {
      setError(e.message);
    } finally {
      setRunning(false);
    }
  }

  // Window re-scope (deterministic facts, no AI, no persist).
  useEffect(() => {
    if (!enabled) return;
    if (timeWindow === "maximum" || !campaignId) {
      setScoped(null);
      setScopeEmpty(false);
      setScopeError(null);
      return;
    }
    let cancelled = false;
    setScoping(true);
    setScopeEmpty(false);
    setScopeError(null);
    fetch(`/api/campaigns/${campaignId}/report/scope?window=${timeWindow}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.ok) setScoped(d.signals);
        else if (d.status === "no_data") {
          setScoped(null);
          setScopeEmpty(true);
        } else {
          setScoped(null);
          setScopeError(d.error || "Could not load this window.");
        }
      })
      .catch((e) => !cancelled && setScopeError(e.message))
      .finally(() => !cancelled && setScoping(false));
    return () => {
      cancelled = true;
    };
  }, [enabled, timeWindow, campaignId]);

  return { running, error, timeWindow, setTimeWindow, scoped, scoping, scopeEmpty, scopeError, runReport };
}
