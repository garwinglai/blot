"use client";

import { CheckIcon } from "@heroicons/react/24/outline";

/**
 * One row in the plan-edit checklist.
 *
 *  - "pending"  → empty circle
 *  - "spinning" → animated spinner
 *  - "done"     → check icon
 *  - "muted"    → faded empty circle (used in stale / kept-as-is final states)
 *
 * When `selectable` is set the left indicator becomes a pre-checked checkbox the
 * user can deselect to skip that change. A skipped row dims. When Blot suggests a
 * different value (`blotSuggestion` + `onToggleBlot`), the row shows a one-tap
 * swap between the user's value and Blot's — folding the old "Apply Blot's"
 * button into the row it applies to.
 */
export default function DiffRow({
  status, label, fromDisplay, toDisplay, faded, indent = false,
  selectable = false, included = true, onToggle, disabledToggle = false,
  usingBlot = false, swapLabel, onToggleBlot,
}) {
  const dim = faded || (selectable && !included);
  return (
    <div className={`flex items-center gap-3 py-1 ${indent ? "pl-6" : ""} ${dim ? "opacity-50" : ""}`}>
      {selectable ? (
        <Checkbox checked={included} onToggle={onToggle} disabled={disabledToggle} />
      ) : (
        <Indicator status={status} />
      )}
      <div className="flex-1 min-w-0 text-[12px] text-ink flex items-baseline gap-2 flex-wrap">
        <span className="font-medium">{label}</span>
        {fromDisplay ? <span className="text-slate/55">{fromDisplay}</span> : null}
        {fromDisplay ? <span className="text-slate/35">→</span> : null}
        <span className="text-ink">{toDisplay}</span>
        {usingBlot ? <span className="text-plum/70 text-[10.5px]">(Blot's pick)</span> : null}
        {swapLabel && onToggleBlot ? (
          <button
            type="button"
            onClick={onToggleBlot}
            className="text-plum/80 hover:text-plum text-[11px] underline decoration-plum/30 underline-offset-2"
          >
            {swapLabel}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function Checkbox({ checked, onToggle, disabled = false }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      disabled={disabled}
      role="checkbox"
      aria-checked={checked}
      className={`flex-shrink-0 w-4 h-4 rounded flex items-center justify-center border transition-colors ${
        disabled ? "cursor-not-allowed" : ""
      } ${
        checked
          ? "bg-plum border-plum text-cream hover:bg-plum/90"
          : "bg-transparent border-slate/40 hover:border-slate/60"
      }`}
    >
      {checked ? <CheckIcon className="w-3 h-3" strokeWidth={3} /> : null}
    </button>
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
