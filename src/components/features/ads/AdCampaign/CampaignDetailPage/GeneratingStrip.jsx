"use client";

import { ChevronLeftIcon } from "@heroicons/react/16/solid";

/**
 * The folded panel: a thin strip that still spins and still counts, so folding it away never
 * hides that work is running. The whole strip is the expand button, not a 16px chevron.
 */
export default function GeneratingStrip({ stopping, done, total, onToggle }) {
  const label = stopping ? "Stopping" : total > 0 ? `Generating creatives, ${done} of ${total} done` : "Generating creatives";
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded="false"
      aria-label={`Expand. ${label}`}
      title="Expand"
      className="flex h-full w-full flex-col items-center gap-3 pt-3.5 text-slate hover:text-ink hover:bg-slate/[0.06] transition-colors"
    >
      <ChevronLeftIcon aria-hidden="true" className="w-4 h-4" />
      <span className="w-4 h-4 rounded-full border-2 border-plum/25 border-t-plum animate-spin shrink-0" />
      {!stopping && total > 0 && (
        <span className="text-[11px] tabular-nums leading-tight text-center">
          {done}
          <span className="block text-slate/60">of</span>
          {total}
        </span>
      )}
    </button>
  );
}
