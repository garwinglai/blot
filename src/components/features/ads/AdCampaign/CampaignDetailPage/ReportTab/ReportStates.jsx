"use client";

import Image from "next/image";
import { CheckIcon } from "@heroicons/react/24/solid";
import useElapsedSeconds from "../useElapsedSeconds";
import { formatElapsed } from "../generatingEta";
import { analysisEtaLine } from "./analysisEta";

// The stages a report runs, in order, each keyed to the `step` event the server sends as that
// stage actually starts (analyzeCampaign). The checklist follows the run, so it never shows a
// step done before it is, and never sits on "Writing" while Blot is still reading a page.
const ANALYSIS_STEPS = [
  { key: "numbers", label: "Pulling this campaign's latest numbers from Meta" },
  { key: "creatives", label: "Looking at your ads and what has run before" },
  { key: "pages", label: "Checking your landing page" },
  { key: "writing", label: "Writing your analysis" },
];

/** How many steps are done, given the one the run is on now. Before the first event: none. */
export function stepsDone(step) {
  const at = ANALYSIS_STEPS.findIndex((s) => s.key === step);
  return at < 0 ? 0 : at;
}

/**
 * The checklist plus a clock. The clock counts from when this mounts, which is the click (the
 * report swaps to it while the billing gates run), and stays mounted into the run, so it never
 * restarts. The line beside it says how long a read usually takes, measured, not promised.
 */
export function AnalysisThinker({ step = null, freshPages = false }) {
  const done = stepsDone(step);
  const elapsed = useElapsedSeconds(null);
  return (
    <div className="max-w-sm mx-auto py-16" aria-busy="true" aria-live="polite">
      <ul className="space-y-3.5">
        {ANALYSIS_STEPS.map(({ key, label }, i) => {
          const isDone = i < done;
          const isActive = i === done; // the step currently running
          return (
            <li key={key} className="flex items-center gap-3">
              <span className="flex-shrink-0 w-5 h-5 flex items-center justify-center">
                {isDone ? (
                  <CheckIcon className="w-[18px] h-[18px] text-sage-deep" />
                ) : isActive ? (
                  <span className="w-4 h-4 border-2 border-plum border-t-transparent rounded-full animate-spin" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-slate/25" />
                )}
              </span>
              <span className={`text-[13px] ${isActive ? "text-ink" : "text-slate"}`}>
                {label}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-5 pl-8 text-[12px] text-slate">
        <span className="tabular-nums text-ink">{formatElapsed(elapsed)}</span>
        <span aria-hidden="true"> · </span>
        {analysisEtaLine(elapsed, { freshPages })}
      </p>
    </div>
  );
}

/**
 * The end of the read, while there is still more of it coming.
 *
 * ⚠️ A REPORT STREAMING IN DOES NOT LOOK LIKE WRITING, IT LOOKS LIKE MOVEMENT. The analysis arrives
 * with headings, tables and ad images, and the column auto-scrolls to keep the newest line in view —
 * so from the owner's seat the whole page slides and there is nothing saying whether it is nearly
 * done, stuck, or finished a paragraph ago. The thinker covers the wait BEFORE the first word; from
 * the first word to the last there was no signal at all.
 *
 * The words carry the meaning on their own, so a reader who has turned motion off loses nothing.
 *
 * ⚠️ IT RIDES ON THE DRAWER'S TOP EDGE (MovesDrawer), NOT UNDER THE TEXT. Under the text it was
 * below the fold whenever the owner scrolled up to read, which is most of the time a read prints
 * (owner, 2026-11-19). Pinned to the drawer it is always in view, open or folded, on every tab.
 */
export function AnalysisWriting() {
  return (
    <p
      className="flex items-center gap-2 rounded-full border border-slate/15 bg-card px-3 py-1.5 text-[11.5px] font-medium text-slate shadow-[0_4px_14px_-6px_rgba(0,0,0,0.25)]"
      aria-live="polite"
    >
      {/* Same caret as a streaming chat reply: one idea, one shape, wherever Blot is writing. */}
      <span aria-hidden="true" className="inline-block h-[13px] w-[2px] bg-plum animate-typewriter-caret" />
      Blot is still writing
    </p>
  );
}

// Empty state — no report has been run for this campaign yet. The Analyze
// control lives in the tab row (ReportControls); this just explains what it does.
export function ReportEmpty({ error }) {
  return (
    <div className="h-full flex flex-col items-center justify-center text-center px-6 -mt-24">
      <div className="max-w-md">
        <Image
          src="/blottie/chart.png"
          alt=""
          width={56}
          height={56}
          className="mx-auto mb-4 opacity-90"
          unoptimized
        />
        <h3 className="text-[15px] font-semibold text-ink">No report yet</h3>
        <p className="text-[13px] text-slate mt-1">
          Click Analyze in the top right. Blot will pull this campaign from Meta, read the full funnel, and tell you what to do next.
        </p>
        {error && <p className="text-[12px] text-apricot mt-3">{error}</p>}
      </div>
    </div>
  );
}

