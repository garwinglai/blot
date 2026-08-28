"use client";

import { useEffect, useState } from "react";
import { CheckIcon } from "@heroicons/react/24/outline";

/**
 * What Blot is doing while the owner waits.
 *
 * The read takes 30 to 60 seconds — two page captures, a speed measurement, and a vision pass over
 * every screen — which is far too long for a spinner. Naming the steps makes the wait legible and,
 * incidentally, is the first time the owner learns how much work this is.
 *
 * ⚠️ THE STEPS ARE REAL, THE TIMINGS ARE ESTIMATES, AND THE LAST TICK IS NOT. Every item here is
 * genuinely happening (see auditLandingPage: both viewports scrape in parallel, speed reads
 * alongside them, then one vision call). What we cannot know from the browser is WHEN each finishes,
 * because the route returns once at the end. So the intermediate ticks are elapsed-time estimates.
 *
 * The final step never ticks on a timer — it completes only when the response actually lands. That
 * is the difference between a progress indicator that is roughly right and one that tells you it is
 * finished while it is still working, which is the version that gets caught.
 */
const STEPS = [
  { label: "Opening your page on a phone", at: 4000 },
  { label: "Opening it on a desktop", at: 8000 },
  { label: "Measuring how fast it loads from an ad", at: 14000 },
  { label: "Reading every screen", at: 24000 },
  // No `at`: this one waits for the real thing.
  { label: "Writing your report" },
];

export default function AnalyzingChecklist() {
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const started = Date.now();
    const id = setInterval(() => setElapsed(Date.now() - started), 500);
    return () => clearInterval(id);
  }, []);

  // The furthest step whose estimate has passed is the one in progress; everything before it reads
  // as done. Never runs past the last timed step, so "Writing your report" stays pending.
  const done = STEPS.filter((s) => s.at && elapsed > s.at).length;

  return (
    <ul className="space-y-2.5 w-full max-w-xs" aria-live="polite" aria-busy="true">
      {STEPS.map((s, i) => {
        const complete = i < done;
        const active = i === done;
        return (
          <li key={s.label} className="flex items-center gap-2.5 text-[13px]">
            <span
              className={`flex items-center justify-center h-4 w-4 rounded-full shrink-0 border transition-colors ${
                complete ? "bg-plum border-plum" : active ? "border-plum" : "border-slate/25"
              }`}
              aria-hidden="true"
            >
              {complete && <CheckIcon className="h-2.5 w-2.5 text-cream" strokeWidth={3} />}
              {active && <span className="h-1.5 w-1.5 rounded-full bg-plum animate-pulse" />}
            </span>
            <span className={complete ? "text-slate" : active ? "text-ink font-medium" : "text-slate/45"}>
              {s.label}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
