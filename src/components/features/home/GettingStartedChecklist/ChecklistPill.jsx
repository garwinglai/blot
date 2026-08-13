"use client";

import { ChevronDownIcon } from "@heroicons/react/24/outline";

const R = 8;
const C = 2 * Math.PI * R;

/**
 * The collapsed checklist: the tour's home once the welcome page closes.
 *
 * A ring rather than a bar because the pill is where the whole welcome page
 * ends up, and "3 of 9" alone reads as a label instead of progress. The ring
 * carries the state at a glance and the count says it exactly.
 */
export default function ChecklistPill({ completedCount, total, onExpand, glow }) {
  const pct = total ? completedCount / total : 0;

  return (
    <button
      type="button"
      onClick={onExpand}
      className={`relative z-10 flex items-center gap-2.5 pl-2.5 pr-3.5 py-2 bg-paper/95 backdrop-blur-sm border border-plum/25
        rounded-full shadow-md text-sm text-ink hover:border-plum/50 transition-colors ${glow ? "checklist-pulse" : ""}`}
    >
      <svg width="22" height="22" viewBox="0 0 22 22" className="shrink-0 -rotate-90" aria-hidden="true">
        <circle cx="11" cy="11" r={R} fill="none" strokeWidth="2.5" className="stroke-slate/15" />
        <circle
          cx="11"
          cy="11"
          r={R}
          fill="none"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeDasharray={C}
          strokeDashoffset={C * (1 - pct)}
          className="stroke-plum transition-[stroke-dashoffset] duration-500"
        />
      </svg>
      <span className="font-medium">Getting started</span>
      <span className="text-plum font-medium tabular-nums">
        {completedCount}/{total}
      </span>
      <ChevronDownIcon className="w-3.5 h-3.5 text-slate" />
    </button>
  );
}
