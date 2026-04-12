"use client";

import { CheckIcon } from "@heroicons/react/24/outline";

/**
 * One row in the plan-edit checklist.
 *
 *  - "pending"  → empty circle
 *  - "spinning" → animated spinner
 *  - "done"     → check icon
 *  - "muted"    → faded empty circle (used in stale / kept-as-is final states)
 */
export default function DiffRow({ status, label, fromDisplay, toDisplay, blotSuggestion, faded }) {
  return (
    <div className={`flex items-center gap-3 py-1 ${faded ? "opacity-50" : ""}`}>
      <Indicator status={status} />
      <div className="flex-1 min-w-0 text-[12px] text-ink flex items-baseline gap-2 flex-wrap">
        <span className="font-medium">{label}</span>
        {fromDisplay ? <span className="text-slate/55">{fromDisplay}</span> : null}
        {fromDisplay ? <span className="text-slate/35">→</span> : null}
        <span className="text-ink">{toDisplay}</span>
        {blotSuggestion ? (
          <span className="text-slate/60 italic">· Blot suggests {blotSuggestion}</span>
        ) : null}
      </div>
    </div>
  );
}

function Indicator({ status }) {
  if (status === "spinning") {
    return (
      <div className="flex-shrink-0 w-3.5 h-3.5 border-2 border-slate/30 border-t-ink rounded-full animate-spin" />
    );
  }
  if (status === "done") {
    return <CheckIcon className="flex-shrink-0 w-3.5 h-3.5 text-ink" strokeWidth={2.5} />;
  }
  return <div className="flex-shrink-0 w-3 h-3 border border-slate/35 rounded-full" />;
}
