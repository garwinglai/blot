"use client";

import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import ReportBody from "./ReportBody";
import ReportSection from "./ReportSection";

/**
 * Blot's written reasoning, folded under the drawn report.
 *
 * ⚠️ FOLDED BY DEFAULT, OPEN WHILE IT IS BEING WRITTEN. The summary and the drawn blocks are what
 * an owner scans; the full read is there to be checked, and open it was the longest thing on the
 * page by far. While the stream is printing it stays open, because the auto-scroll follows the
 * newest line and a folded read would leave the owner watching nothing.
 */
export default function ReportFullRead({ body, visuals, streaming = false }) {
  const [open, setOpen] = useState(false);
  if (!body) return null;
  const shown = open || streaming;

  return (
    <ReportSection title="The full analysis" note="The reasoning behind the summary, for when you want to check it.">
      {shown && <ReportBody body={body} visuals={visuals} />}
      {!streaming && (
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={shown}
          className={`${shown ? "mt-4" : ""} inline-flex items-center gap-1.5 text-[12.5px] font-medium text-plum transition-colors hover:text-plum/80`}
        >
          {shown ? "Hide the reasoning" : "Show the reasoning"}
          <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform ${shown ? "rotate-180" : ""}`} aria-hidden="true" />
        </button>
      )}
    </ReportSection>
  );
}
