"use client";

import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";
import { WINDOWS } from "./reportWindows";

/**
 * Report tab controls — the window filter + Reanalyze button. Rendered in the
 * tabs row (right-aligned) by the parent, so they sit on the same line as the
 * Campaign / Report tabs.
 */
export default function ReportControls({ timeWindow, onWindowChange, running, onReanalyze }) {
  return (
    <div className="flex items-center gap-2">
      <select
        value={timeWindow}
        onChange={(e) => onWindowChange(e.target.value)}
        className="bg-paper border border-slate/20 rounded-md px-2.5 py-1.5 text-sm text-ink focus:outline-none focus:border-plum/50"
        aria-label="Time window"
      >
        {WINDOWS.map((w) => (
          <option key={w.value} value={w.value}>{w.label}</option>
        ))}
      </select>
      <Button variant="primary" size="sm" onClick={onReanalyze} disabled={running} className="gap-1.5">
        <ArrowPathIcon className={`w-3.5 h-3.5 ${running ? "animate-spin" : ""}`} />
        {running ? "Analyzing..." : "Reanalyze"}
      </Button>
    </div>
  );
}
