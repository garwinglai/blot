"use client";

import { useTrialStatus } from "@/hooks/billing/useTrialStatus";

/**
 * The trial countdown as a block, for surfaces that have room for a sentence:
 * the billing panel, and the out-of-credits modal.
 *
 * ⚠️ Uses the same hook as the pill and the rail row. A second source would let
 * two countdowns on screen show different numbers.
 *
 * `compact` is the in-modal variant — the modal already has a headline, so the
 * banner there is one line under it rather than a block with its own voice.
 */
export default function TrialBanner({ compact = false }) {
  const { onTrial, expired, daysLeft } = useTrialStatus();

  if (!onTrial || daysLeft == null) return null;

  const urgent = expired || daysLeft <= 2;
  const headline = expired
    ? "Your free trial has ended"
    : daysLeft === 1
      ? "1 day left in your free trial"
      : `${daysLeft} days left in your free trial`;

  if (compact) {
    return (
      <p className={`text-sm font-medium ${urgent ? "text-apricot-deep" : "text-ink"}`}>
        {headline}
      </p>
    );
  }

  return (
    <div
      className={`rounded-xl px-4 py-3 ring-1 ${
        urgent ? "bg-plum text-on-plum ring-plum/40" : "bg-card text-ink ring-ink/10"
      }`}
    >
      <p className="text-sm font-semibold">{headline}</p>
      <p className={`mt-0.5 text-sm ${urgent ? "opacity-85" : "text-slate"}`}>
        {expired
          ? "Pick a plan below to keep building campaigns."
          : "Pick a plan any time. Everything you have made is saved either way."}
      </p>
    </div>
  );
}
