"use client";

import { useCallback, useState } from "react";
import { ArrowRightIcon } from "@heroicons/react/24/outline";

/**
 * Continue button rendered below the StrategistSetupCard after a plan-start
 * synthetic trigger. Dispatches a `blot:plan-continue` window event that
 * useChatOrchestration listens for to advance to the next intake step.
 *
 * Cross-component dispatch (vs. prop-drilled callback) matches the existing
 * `blot:chat-prefill` pattern — keeps ChatMessage decoupled from the
 * orchestration hook.
 *
 * Local clicked state stays true after the first click — the button never
 * re-enables. The user will see the new assistant turn arrive below this
 * message; coming back to this old bubble shouldn't offer the affordance
 * a second time. Provides immediate spinner feedback during the round-trip.
 */
export default function PlanContinueButton() {
  const [clicked, setClicked] = useState(false);

  const handleClick = useCallback(() => {
    if (clicked) return;
    console.log("[blot:client:plan-continue] click");
    setClicked(true);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("blot:plan-continue"));
    }
  }, [clicked]);

  return (
    <div className="mt-3 flex justify-end">
      <button
        type="button"
        onClick={handleClick}
        disabled={clicked}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12px] font-medium rounded-full bg-coal text-cream hover:bg-coal/90 shadow-sm transition-colors disabled:opacity-70 disabled:cursor-not-allowed disabled:hover:bg-coal"
      >
        {clicked ? (
          <>
            <svg
              className="w-3.5 h-3.5 animate-spin"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <circle
                className="opacity-25"
                cx="12"
                cy="12"
                r="10"
                stroke="currentColor"
                strokeWidth="4"
              />
              <path
                className="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
              />
            </svg>
            Setting up...
          </>
        ) : (
          <>
            Looks good, continue
            <ArrowRightIcon className="w-3.5 h-3.5" />
          </>
        )}
      </button>
    </div>
  );
}
