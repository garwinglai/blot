"use client";

import { useCallback, useState } from "react";
import { SparklesIcon } from "@heroicons/react/24/outline";

/**
 * Inline "Plan a campaign" suggestion rendered below an assistant message
 * when the model emits a plan_intent_detected annotation. Click → fires the
 * same handleStartPlanning the toolbar button uses, optionally carrying the
 * product context the agent inferred.
 *
 * Renders nothing when no annotation is present or a plan is already in
 * progress (the PlanningPill carries the resume affordance in that case).
 *
 * After the user clicks once, the button stays mounted but goes disabled so
 * a fast double-click can't enqueue a second plan-start request behind the
 * first one. The planning pill will appear on the next metadata refetch,
 * which hides this suggestion entirely via isPlanning.
 */
export default function PlanIntentSuggestion({
  annotation,
  onStartPlanning,
  isPlanning = false,
}) {
  const [clicked, setClicked] = useState(false);

  const handleClick = useCallback(() => {
    if (!annotation || clicked) return;
    console.log("[blot:client:plan-button] inline suggestion clicked", {
      hasProductContext: !!annotation.product_context,
      objective: annotation.objective_preference || null,
    });
    setClicked(true);
    // Carry the user's explicit ask (objective + goal) the agent captured, so
    // plan-start stores it and the strategist honors it. null when not stated.
    const statedIntent =
      annotation.objective_preference || annotation.campaign_goal
        ? {
            objective_preference: annotation.objective_preference || null,
            campaign_goal: annotation.campaign_goal || null,
          }
        : null;
    onStartPlanning?.(annotation.product_context || null, statedIntent);
  }, [annotation, onStartPlanning, clicked]);

  if (!annotation || isPlanning) return null;

  const label = annotation.label || "Plan a campaign for this";
  const disabled = clicked;

  return (
    <div className="mt-2 flex items-center gap-2">
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-full bg-plum text-cream hover:bg-plum/90 shadow-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:bg-plum"
      >
        <SparklesIcon className="w-3.5 h-3.5" />
        {clicked ? "Starting..." : label}
      </button>
    </div>
  );
}
