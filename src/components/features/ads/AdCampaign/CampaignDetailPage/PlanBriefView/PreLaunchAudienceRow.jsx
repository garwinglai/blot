"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowPathIcon,
  CheckCircleIcon,
  ClockIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";
import { classifyAudienceState } from "@/lib/audiences/state";
import { getCampaignsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";

/**
 * Launch-step audience recheck row.
 *
 * Renders inside the builder's footer above the launch button, only when the plan
 * references a customer audience and the user is on the "launch" step.
 * Lets the user re-poll Meta for the audience's match status right before
 * pushing — covers the case where the audience was still matching at
 * plan-generation time and may have flipped to ready (or too_small) by
 * launch time.
 *
 * Behavior is informational only: it never blocks the launch, and it
 * never auto-regenerates the plan. When a state flip happens that the
 * plan could benefit from, we surface a one-line note pointing the user
 * back to chat for a regen.
 */
export default function PreLaunchAudienceRow({
  list,
  role,
  planData,
  onAudienceRefresh,
}) {
  const [rechecking, setRechecking] = useState(false);
  const [error, setError] = useState(null);
  const [postFlipNote, setPostFlipNote] = useState(null);
  const preStateRef = useRef(null);

  const state = classifyAudienceState(list);

  // After the SWR cache refreshes, compare the new state against the
  // pre-recheck snapshot and surface an inform line if it materially
  // changed. preStateRef is cleared after computing so the note only
  // fires once per recheck (subsequent re-renders from unrelated SWR
  // revalidation don't re-trigger it).
  useEffect(() => {
    const pre = preStateRef.current;
    if (!pre) return;
    if (pre === state) return;
    preStateRef.current = null;

    if ((pre === "matching" || pre === "too_small") && state === "ready") {
      if (!planHasRetentionAdSet(planData)) {
        setPostFlipNote(
          "Audience is now ready. Your plan launches cold-only — start a new chat to regenerate if you want a retention ad set.",
        );
      } else {
        setPostFlipNote("Audience is now ready.");
      }
      return;
    }
    if (pre !== "too_small" && state === "too_small") {
      setPostFlipNote(
        "Audience dropped below Meta's delivery floor. Plan still launches — past customers stay excluded.",
      );
      return;
    }
  }, [state, planData]);

  async function handleCheck() {
    if (rechecking) return;
    setError(null);
    setPostFlipNote(null);
    preStateRef.current = state;
    setRechecking(true);
    try {
      const res = await fetch("/api/strategist/audience-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ list_id: list.id }),
      });
      if (!res.ok) {
        preStateRef.current = null;
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || `Couldn't check audience (${res.status}).`);
      }
      if (onAudienceRefresh) await onAudienceRefresh();
    } catch (err) {
      preStateRef.current = null;
      setError(err?.message || "Couldn't check audience.");
    } finally {
      setRechecking(false);
    }
  }

  const matchCount = list.meta_match_count;
  const isFloor = list.meta_match_count_is_floor === true;
  const roleHint = role === "retention" ? "Targeting + exclusion" : "Exclusion only";

  return (
    <div className="px-4 py-2 max-w-2xl mx-auto border-t border-slate/10">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[12px] text-ink truncate" title={list.name || "Untitled list"}>
          {list.name || "Untitled list"}
        </span>
        <StateBadge state={state} matchCount={matchCount} isFloor={isFloor} />
        <span className="text-[11px] text-slate/55">· {roleHint}</span>
        <button
          type="button"
          onClick={handleCheck}
          disabled={rechecking}
          className="ml-auto inline-flex items-center gap-1 text-[11px] text-plum hover:text-plum/80 disabled:text-slate/40 disabled:cursor-not-allowed transition-colors"
        >
          <ArrowPathIcon className={`w-3 h-3 ${rechecking ? "animate-spin" : ""}`} />
          {rechecking ? "Checking…" : "Check audience"}
        </button>
      </div>
      {postFlipNote && (
        <p className="text-[11px] text-ink/65 leading-relaxed mt-1.5">{postFlipNote}</p>
      )}
      {error && (
        <p className="text-[11px] text-apricot leading-relaxed mt-1.5">{error}</p>
      )}
    </div>
  );
}

function StateBadge({ state, matchCount, isFloor }) {
  if (state === "ready") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 bg-emerald-500/10 border border-emerald-500/30 rounded-full px-1.5 py-0.5">
        <CheckCircleIcon className="w-2.5 h-2.5" /> Ready
        {!isFloor && matchCount != null && matchCount > 0 ? ` · ${matchCount.toLocaleString()}` : ""}
      </span>
    );
  }
  if (state === "matching") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-slate/70 bg-slate/10 rounded-full px-1.5 py-0.5">
        <ClockIcon className="w-2.5 h-2.5" /> Matching
      </span>
    );
  }
  if (state === "too_small") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 bg-amber-500/10 border border-amber-500/30 rounded-full px-1.5 py-0.5">
        <ExclamationTriangleIcon className="w-2.5 h-2.5" /> Too small
      </span>
    );
  }
  if (state === "failed") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-red-700 bg-red-500/10 border border-red-500/30 rounded-full px-1.5 py-0.5">
        <ExclamationTriangleIcon className="w-2.5 h-2.5" /> Failed
      </span>
    );
  }
  if (state === "tos_pending") {
    return (
      <span className="inline-flex items-center gap-1 text-[10px] text-amber-700 bg-amber-500/10 border border-amber-500/30 rounded-full px-1.5 py-0.5">
        <ExclamationTriangleIcon className="w-2.5 h-2.5" /> Paused
      </span>
    );
  }
  return null;
}

function planHasRetentionAdSet(planData) {
  if (!planData) return false;
  const campaigns = getCampaignsFromPlan(planData);
  for (const c of campaigns) {
    for (const a of c.ad_sets || []) {
      const role = String(a?.audience_role || a?.audience_type || "").toLowerCase();
      if (role === "retention" || role === "warm" || role === "lookalike") return true;
    }
  }
  return false;
}
