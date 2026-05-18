"use client";

import { useCallback } from "react";
import { SparklesIcon } from "@heroicons/react/24/outline";

/**
 * Inline "Plan a campaign" suggestion rendered below an assistant message
 * when the model emits a plan_intent_detected annotation. Click → fires the
 * same handleStartPlanning the toolbar button uses, optionally carrying the
 * product context the agent inferred.
 *
 * Renders nothing when no annotation is present or a plan is already in
 * progress (the PlanningPill carries the resume affordance in that case).
 */
export default function PlanIntentSuggestion({
  annotation,
  onStartPlanning,
  isPlanning = false,
}) {
  const handleClick = useCallback(() => {
    if (!annotation) return;
    console.log("[blot:client:plan-button] inline suggestion clicked", {
      hasProductContext: !!annotation.product_context,
    });
    onStartPlanning?.(annotation.product_context || null);
  }, [annotation, onStartPlanning]);

  if (!annotation || isPlanning) return null;

  const label = annotation.label || "Plan a campaign for this";

  return (
    <div className="mt-2 flex items-center gap-2">
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-full bg-plum text-paper hover:bg-plum/90 shadow-sm transition-colors"
      >
        <SparklesIcon className="w-3.5 h-3.5" />
        {label}
      </button>
    </div>
  );
}
