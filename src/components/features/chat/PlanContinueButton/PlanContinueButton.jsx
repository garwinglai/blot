"use client";

import { useCallback } from "react";
import { ArrowRightIcon } from "@heroicons/react/24/outline";

/**
 * Continue button rendered below the StrategistSetupCard after a plan-start
 * synthetic trigger. Dispatches a `blot:plan-continue` window event that
 * useChatOrchestration listens for to advance to the next intake step.
 *
 * Cross-component dispatch (vs. prop-drilled callback) matches the existing
 * `blot:chat-prefill` pattern — keeps ChatMessage decoupled from the
 * orchestration hook.
 */
export default function PlanContinueButton() {
  const handleClick = useCallback(() => {
    console.log("[blot:client:plan-continue] click");
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("blot:plan-continue"));
    }
  }, []);

  return (
    <div className="mt-3 flex justify-end">
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-full bg-plum text-paper hover:bg-plum/90 shadow-sm transition-colors"
      >
        Looks good, continue
        <ArrowRightIcon className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
