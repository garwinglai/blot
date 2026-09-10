"use client";

import { useEffect, useRef, useState } from "react";

/**
 * How long this has been going.
 *
 * ⚠️ IT COUNTS AND IT DOES NOT ESTIMATE, AND THAT IS A CORRECTION. This shipped
 * carrying its own "usually 1 to 2 minutes" line, which put a SECOND and
 * different estimate on a panel whose header already says "about a minute" —
 * two numbers, disagreeing, six lines apart, on the screen where a stranger is
 * deciding whether this thing is careful. The header owns the estimate. This
 * owns the clock. Remove before adding.
 *
 * ⚠️ THE STEP-ONE SCREEN DELIBERATELY REFUSES TO SHOW A CLOCK AND THIS ONE MUST.
 * LookingForSite covers a few seconds, where a timer is pressure. This covers
 * most of a minute, and a minute-long wait with no counter is the one that makes
 * people close the tab: without it there is no way to tell "working" from
 * "hung".
 *
 * ⚠️ FROM 0:00, NOT FROM 0:30. It used to hide until thirty seconds had passed,
 * on the theory that a stopwatch on a short wait is pressure. That reasoning
 * belongs to step one, and applying it here produced the opposite of the
 * intended effect: the counter appeared out of nowhere, a third of the way in,
 * already reading a number nobody watched accumulate — which looks like a timer
 * that started late rather than one that was politely hidden. Reported as a bug,
 * and it was one.
 */

/**
 * When to stop implying this is normal.
 *
 * ⚠️ MEASURED, AND HERE IS THE MEASUREMENT. Live on nike.com, 2026-09-06:
 * `[onboarding/analyze] timing total: 49081ms`, of which 29.7s was the crawl and
 * 18.9s the model reads that follow it. The panel header quotes "about a
 * minute", so this sits beyond that at two — the point where the quoted estimate
 * has visibly been missed and saying nothing would be the dishonest option.
 *
 * ⚠️ IT IS NOT AN ESTIMATE AND MUST NOT BECOME ONE. Nothing renders this number.
 * It is the threshold for changing what the line says, which is why it can be a
 * single figure where an estimate would have to be a range.
 */
export const SLOW_AFTER_MS = 3 * 60 * 1000;

/**
 * ⚠️ "DEPENDING ON HOW BIG YOUR SITE IS" IS THE LOAD-BEARING HALF, NOT PADDING.
 * The spread is real and it is caused by exactly that: measured 49s on nike.com
 * (4 pages crawled) and 64s on aloyoga.com (7 pages, 457 images), and both of
 * those are inside a range that has to also cover a slow origin. Quoting a bare
 * range invites "why is mine taking longer than the number you gave me". Naming
 * the reason answers it before it is asked, and it happens to be true.
 *
 * ⚠️ THE ONLY ESTIMATE ON THE SCREEN. LeadPanel's header used to carry its own
 * ("about a minute") and for a while both were rendered six lines apart, saying
 * different things. The header states what is happening, this states how long.
 */
const DURATION = "Usually 1 to 3 minutes, depending on how big your site is.";

const clock = (ms) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

export default function AnalysisWait({ streaming }) {
  /**
   * ⚠️ THE CLOCK STARTS ON MOUNT, NOT WHEN `streaming` FLIPS TRUE, AND THAT IS
   * THE OTHER HALF OF THE LATE-START BUG. `streaming` only goes true when the
   * first NDJSON byte arrives, and the route does a lead read, a reuse lookup, a
   * rate-limit check and a write before it sends anything — several seconds in
   * which the visitor is already sitting on this screen watching a checklist.
   * Counting from the moment they can see the panel is the honest start.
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
      {/* ⚠️ `aria-live="off"` ON A TICKING NUMBER. Anything else makes a screen
          reader announce the elapsed time once a second, forever, over the top
          of the checklist rows that actually say what is happening. */}
      <span className="font-mono tabular-nums">{clock(elapsed)}</span>
      <span>{elapsed > SLOW_AFTER_MS ? "Taking longer than usual. Some sites are slow to open." : DURATION}</span>
    </p>
  );
}
