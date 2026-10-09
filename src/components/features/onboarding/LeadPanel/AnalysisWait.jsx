"use client";

import { useEffect, useRef, useState } from "react";

/**
 * How long this has been going.
 *
 * ⚠️ It shows a clock from 0:00, unlike LookingForSite's few-second wait. A
 * minute-long wait with no counter looks hung, and a counter that appears
 * partway in looks like it started late.
 */

/**
 * When to stop implying this is normal, at the top of DURATION's range.
 *
 * It is a threshold for changing what the line says, not an estimate. Nothing
 * renders this number.
 */
export const SLOW_AFTER_MS = 2 * 60 * 1000;

/**
 * The only estimate on the screen. LeadPanel's header says what is happening,
 * this says how long. "Depending on how big your site is" names the real cause of
 * the spread, which answers "why is mine slower" before it is asked.
 */
/**
 * Measured 2026-10-09 on the dev server, three sites at once: gymshark.com 56s,
 * deathwishcoffee.com 44s, calendly.com 48s (landing page read off). Re-measure
 * if the page read comes back on: it ran 85s on nike.com by itself.
 */
const DURATION = "Usually about a minute, a little longer for big sites.";

const clock = (ms) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

export default function AnalysisWait({ streaming }) {
  /**
   * ⚠️ The clock starts on mount, not when `streaming` flips true. `streaming`
   * waits for the first NDJSON byte, and the route spends several seconds on
   * reads, a rate-limit check and a write before sending anything, while the
   * visitor is already watching this screen.
   */
  const startedAt = useRef(Date.now());
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    const tick = () => setElapsed(Date.now() - startedAt.current);
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, []);

  // Gone the moment there is a report to read. The checklist's own summary line
  // is the receipt for the wait; a frozen stopwatch beside it would be clutter.
  if (!streaming) return null;

  return (
    <p className="flex items-baseline gap-2.5 text-sm text-slate" role="status" aria-live="off">
      {/* ⚠️ `aria-live="off"` on a ticking number: anything else makes a screen
          reader announce the elapsed time once a second, forever, over the top
          of the checklist rows that actually say what's happening. */}
      <span className="font-mono tabular-nums">{clock(elapsed)}</span>
      <span>{elapsed > SLOW_AFTER_MS ? "Taking longer than usual. Some sites are slow to open." : DURATION}</span>
    </p>
  );
}
