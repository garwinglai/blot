"use client";

import { useEffect, useState } from "react";
import { getUserTimeZone } from "@/lib/utils/timezone";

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
  const [stream, setStream] = useState(null); // live analysis (verdict + body + visuals) while running
  // Reanalyze cooldown — { secondsLeft, lastAnalyzedAt }. Not an error: the last read is
  // still on screen and still current, so this surfaces as a modal, not a red banner.
  const [cooldown, setCooldown] = useState(null);

  const [timeWindow, setTimeWindow] = useState("maximum");
  const [scoped, setScoped] = useState(null);
  const [scoping, setScoping] = useState(false);
  const [scopeEmpty, setScopeEmpty] = useState(false); // window had no delivery
  const [scopeError, setScopeError] = useState(null); // a real failure (not "no data")

  // refreshPages: the owner said their website changed since Blot last read it (PageChangedModal).
  async function runReport({ refreshPages = false } = {}) {
    if (!campaignId) return;
    setRunning(true);
    setError(null);
    setCooldown(null);
    setStream({ headline: null, body: "", composite_health: null, visuals: null, facts: null, step: null, refreshPages });
    try {
      const res = await fetch(`/api/campaigns/${campaignId}/report`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ timeZone: getUserTimeZone(), refreshPages }),
      });
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        // Out of credits → the add-credits modal (belt-and-suspenders; the button
        // pre-checks credits, but the server is the real gate).
        if (res.status === 402 && data.error === "out_of_credits") {
          window.dispatchEvent(new CustomEvent("blot:out-of-credits", {
            detail: { plan: data.plan, heldBack: data.heldBack, purchasedDollars: data.purchasedDollars },
          }));
          return;
        }
        // Read too recently → the countdown modal. The persisted read on screen IS the
        // current one, so we leave it alone and say when a fresh one is worth running.
        if (res.status === 429 && data.error === "cooldown") {
          setCooldown({ secondsLeft: data.seconds_left || 0, lastAnalyzedAt: data.last_analyzed_at || null });
          return;
        }
        throw new Error(data.error || "Analysis failed");
      }
      // Read the NDJSON event stream: `step` (the stage the run is actually on), `facts` (the
      // numbers, drawn while Blot keeps reading), `context` (visuals) → repeated `analysis`
      // (verdict + body filling in as Blot writes) → `done`. Each line is one JSON event.
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() || ""; // keep the trailing partial line
        for (const line of lines) {
          if (!line.trim()) continue;
          let evt;
          try {
            evt = JSON.parse(line);
          } catch {
            continue;
          }
          if (evt.type === "step") {
            setStream((s) => ({ ...s, step: evt.step }));
          } else if (evt.type === "facts") {
            setStream((s) => ({ ...s, facts: evt.facts || null }));
          } else if (evt.type === "context") {
            setStream((s) => ({ ...s, visuals: evt.visuals, prior_learnings: evt.prior_learnings || null }));
          } else if (evt.type === "analysis") {
            setStream((s) => ({
              ...s,
              headline: evt.headline ?? s.headline,
              body: typeof evt.body === "string" ? evt.body : s.body,
              composite_health: evt.composite_health ?? s.composite_health,
            }));
          } else if (evt.type === "done") {
            if (evt.ok === false && evt.error) setError(evt.error);
          } else if (evt.type === "error") {
            setError(evt.error);
          }
        }
      }
      // Load the persisted view (recommendations + numbers) back. The moves are
      // written server-side just before the stream closes, but SWR can occasionally
      // revalidate against a read that hasn't surfaced them yet, so we refresh again a
      // beat later — that guarantees the recommended moves land without a manual reload.
      await onRefresh?.();
      setTimeout(() => onRefresh?.(), 800);
    } catch (e) {
      setError(e.message);
    } finally {
      setRunning(false);
      setStream(null); // hand off to the persisted health render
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

  return {
    running, error, stream, timeWindow, setTimeWindow, scoped, scoping, scopeEmpty, scopeError, runReport,
    cooldown, dismissCooldown: () => setCooldown(null),
  };
}
