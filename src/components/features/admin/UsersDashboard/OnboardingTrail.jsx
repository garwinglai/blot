"use client";

import { CheckIcon } from "@heroicons/react/24/outline";

/**
 * The step list as the user walked it, so a drop-off reads as a place in a
 * sequence instead of a number. Steps are already filtered to the ones this
 * user actually saw — a non-Shopify account never had a products step.
 */
export default function OnboardingTrail({ trail }) {
  return (
    <ol className="space-y-1.5">
      {trail.map((step) => (
        <li key={step.id} className="flex items-center gap-2.5 text-sm">
          <span
            className={`flex items-center justify-center w-4 h-4 rounded-full shrink-0 border ${
              step.status === "done"
                ? "bg-sage/15 border-sage/40 text-sage"
                : step.status === "current"
                  ? "border-apricot bg-apricot/15"
                  : "border-slate/25"
            }`}
          >
            {step.status === "done" && <CheckIcon className="w-2.5 h-2.5" strokeWidth={3} />}
          </span>
          <span className={step.status === "todo" ? "text-slate/60" : "text-ink"}>
            {step.label}
          </span>
          {step.status === "current" && (
            <span className="text-xs text-apricot-deep">stopped here</span>
          )}
        </li>
      ))}
    </ol>
  );
}
