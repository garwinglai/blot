"use client";

import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";

/**
 * Report tab control — the Reanalyze button. Rendered in the tabs row by the
 * parent, so it sits on the same line as the Campaign / Report tabs. This is the
 * one control that affects the whole report; the window filter that only scopes
 * the numbers lives with the numbers (ReportNumbers), not up here.
 */
export default function ReportControls({ running, onReanalyze, hasReport }) {
  return (
    <Button variant="primary" size="sm" onClick={onReanalyze} disabled={running} className="gap-1.5">
      <ArrowPathIcon className={`w-3.5 h-3.5 ${running ? "animate-spin" : ""}`} />
      {running ? "Analyzing..." : hasReport ? "Reanalyze" : "Analyze"}
    </Button>
  );
}
