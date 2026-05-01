"use client";

import { useState } from "react";
import PlanRegenerationReview from "./PlanRegenerationReview";

// Master §4 + §10 input_drift surface — when source inputs (audience,
// economics, creative direction) diverge from the snapshot the plan was
// built against, the analyzer's input_drift branch fires. This banner
// renders above the plan so the user knows the rest of the dashboard is
// being interpreted against potentially stale inputs.
//
// Per master §4 the analyzer pauses other findings during the
// pending-confirmation window — UI surfaces the affected dimensions and
// expands inline into PlanRegenerationReview when the user clicks
// "Review changes".
const DIMENSION_LABEL = {
  audience: "Audience",
  economics: "Pricing / unit economics",
  creative: "Creative direction",
  market: "Market signals (CPM, seasonality)",
};

export default function PlanInputDriftBanner({ driftFinding, onConfirm, onRevert }) {
  const [reviewOpen, setReviewOpen] = useState(false);
  if (!driftFinding) return null;
  const dimensions = driftFinding.signal_data?.affected_dimensions
    || driftFinding.finding?.affected_dimensions
    || [];

  return (
    <div className="space-y-2">
      <aside className="rounded-xl border border-apricot/40 bg-apricot/10 px-4 py-3 space-y-2">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[13px] font-semibold text-ink">Plan inputs have shifted</p>
            <p className="text-[12px] text-ink/75 leading-relaxed mt-1">
              {driftFinding.finding?.summary
                || "The signals this plan was built against have changed. Other analyzer output is paused until you confirm or regenerate."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setReviewOpen((v) => !v)}
            className="text-[12px] font-medium text-plum hover:text-plum/80 shrink-0"
          >
            {reviewOpen ? "Hide" : "Review changes"}
          </button>
        </div>
        {dimensions.length > 0 && (
          <ul className="flex flex-wrap gap-1.5 mt-1">
            {dimensions.map((d) => (
              <li key={d} className="text-[11px] px-2 py-0.5 rounded-full bg-paper border border-slate/20 text-ink/75">
                {DIMENSION_LABEL[d] || d}
              </li>
            ))}
          </ul>
        )}
      </aside>
      {reviewOpen && (
        <PlanRegenerationReview
          driftFinding={driftFinding}
          onConfirm={onConfirm}
          onRevert={onRevert}
        />
      )}
    </div>
  );
}
