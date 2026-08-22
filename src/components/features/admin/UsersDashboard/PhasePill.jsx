"use client";

import { PAYWALL_STEP } from "@/lib/onboarding/steps";

/**
 * Where someone stopped, coloured by what it means rather than decoratively.
 * The paywall gets its own tone: stopping there is a person who did all the
 * setup work and balked at the price, which is a different problem from
 * stalling halfway through the brand review.
 */
export default function PhasePill({ onboarding }) {
  const { done, started, stepId, label, stepIndex, totalSteps } = onboarding;

  const tone = done
    ? "text-sage border-sage/30 bg-sage/10"
    : !started
      ? "text-slate border-slate/25 bg-slate/5"
      : stepId === PAYWALL_STEP
        ? "text-apricot-deep border-apricot/40 bg-apricot/10"
        : "text-plum border-plum/30 bg-plum/10";

  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`rounded-full border px-2 py-0.5 text-xs whitespace-nowrap ${tone}`}>
        {label}
      </span>
      {!done && started && (
        <span className="text-xs text-slate tabular-nums">
          {stepIndex}/{totalSteps}
        </span>
      )}
    </span>
  );
}
