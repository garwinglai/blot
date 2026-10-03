"use client";

import { BlotMascot } from "@/components/ui/Icons";
import { formatElapsed } from "./generatingEta";

/**
 * The folded panel: a thin strip where Blot is still at work and the count still moves, so
 * folding it away never hides that work is running. The clock keeps counting here too. The
 * whole strip expands it, not only the tab on its seam.
 */
export default function GeneratingStrip({ stopping, done, total, elapsed = 0, onToggle }) {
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
      <BlotMascot className="w-5 h-5 shrink-0" />
      {!stopping && total > 0 && (
        <span className="text-[11px] tabular-nums leading-tight text-center">
          {done}
          <span className="block text-slate/60">of</span>
          {total}
        </span>
      )}
      {!stopping && <span className="text-[10px] tabular-nums text-slate/70">{formatElapsed(elapsed)}</span>}
    </button>
  );
}
