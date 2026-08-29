"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { CheckIcon } from "@heroicons/react/24/solid";

// The real, ordered steps Blot runs during a report. Each line maps to an actual
// pipeline stage (fetch → diagnose → see creatives → compare trends → write), so the
// checklist tracks what is genuinely happening, not a cosmetic animation.
const ANALYSIS_STEPS = [
  "Pulling this campaign's latest numbers from Meta",
  "Reading the funnel and benchmarking it",
  "Looking at your ad creatives",
  "Comparing recent performance to its lifetime",
  "Writing your analysis",
];

// When each step flips to done (ms). Estimated cadence — the report is one request,
// so we don't get true per-step events. The LAST step has NO timer: it stays in
// progress until the response lands (this component unmounts when the report
// renders), so we never show "done" while Blot is still working.
const STEP_DONE_AT = [1200, 4000, 8000, 12500];

export function AnalysisThinker() {
  const [done, setDone] = useState(0); // count of completed steps
  useEffect(() => {
    const timers = STEP_DONE_AT.map((d, i) => setTimeout(() => setDone((v) => Math.max(v, i + 1)), d));
    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <div className="max-w-sm mx-auto py-16" aria-busy="true" aria-live="polite">
      <ul className="space-y-3.5">
        {ANALYSIS_STEPS.map((label, i) => {
          const isDone = i < done;
          const isActive = i === done; // the step currently running
          return (
            <li key={label} className="flex items-center gap-3">
              <span className="flex-shrink-0 w-5 h-5 flex items-center justify-center">
                {isDone ? (
                  <CheckIcon className="w-[18px] h-[18px] text-sage-deep" />
                ) : isActive ? (
                  <span className="w-4 h-4 border-2 border-plum border-t-transparent rounded-full animate-spin" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-slate/25" />
                )}
              </span>
              <span className={`text-[13px] ${isDone ? "text-slate" : isActive ? "text-ink" : "text-slate/40"}`}>
                {label}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="text-[11px] text-slate/45 mt-5 pl-8">Blot reads everything before it speaks.</p>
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
 * The caret marks exactly where the next word will land, which is the one thing the moving text
 * cannot say for itself. The words beside it carry the meaning on their own, so a reader who has
 * turned motion off loses nothing.
 */
export function AnalysisWriting() {
  return (
    <p className="mt-3 flex items-center gap-2 text-[11px] text-slate" aria-live="polite">
      {/* Same caret as a streaming chat reply — one idea, one shape, wherever Blot is writing. */}
      <span aria-hidden="true" className="inline-block w-[2px] h-[13px] bg-plum animate-typewriter-caret" />
      Still writing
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

function Bar({ className = "" }) {
  return <div className={`bg-slate/10 rounded animate-pulse ${className}`} />;
}

/**
 * Skeleton for the numbers region (KPIs + trend + conversion path + breakdown).
 * Shown while the window filter re-scopes — the verdict and findings stay put.
 */
export function NumbersSkeleton() {
  return (
    <div aria-busy="true">
      <div className="flex gap-8 mt-5">
        <Bar className="h-9 w-16" />
        <Bar className="h-9 w-16" />
        <Bar className="h-9 w-16" />
      </div>
      <Bar className="h-14 w-full mt-6 rounded-lg" />
      <div className="mt-7 space-y-2">
        <Bar className="h-4 w-28" />
        <Bar className="h-5 w-full" />
        <Bar className="h-5 w-full" />
        <Bar className="h-5 w-3/4" />
      </div>
      <div className="mt-7 space-y-2.5">
        <Bar className="h-4 w-24" />
        <Bar className="h-4 w-full" />
        <Bar className="h-4 w-full" />
      </div>
    </div>
  );
}

export function formatRelative(date) {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
