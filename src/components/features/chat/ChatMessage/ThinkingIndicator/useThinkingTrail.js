"use client";

import { useEffect, useState } from "react";

/**
 * Everything this turn has been through, in order, with how long each part took.
 *
 * ## ⚠️ THE STATUS LINE THREW AWAY ITS OWN HISTORY
 *
 * Blot already reports what it is doing — a written label per tool, plus the beat
 * line while it reasons between them (see beatStatusLabel). But only ONE of those
 * was ever on screen: each new label overwrote the last, so a turn that read a
 * landing page, pulled a year of spend and priced a budget looked, at every
 * moment, like a turn doing exactly one thing. Measured 2026-09-11, the median
 * turn is 42s and the worst was 488s, and for all of it the only honest answer to
 * "what has it actually done?" was gone.
 *
 * ⚠️ DERIVED FROM THE LABEL PROP, NOT FROM NEW STATE ANYWHERE ELSE. The indicator
 * is already handed every label change, so the history is free here. Threading a
 * trail down from useChat would have meant new state in four components between
 * the SSE reader and this one, all of it reconstructable from what this component
 * can already see.
 *
 * ⚠️ IT RESETS WITH THE TURN, AND THAT IS THE MOUNT. The indicator is rendered
 * only while a turn is in flight, so it unmounts when the answer lands and
 * remounts on the next one. Same clock as the elapsed timer beside it. Nothing to
 * clear, and no way for one turn's trail to bleed into the next.
 *
 * @param {string|null} step the label on screen right now.
 * @returns {{label: string, startedAt: number, endedAt: number|null}[]}
 */
export default function useThinkingTrail(step) {
  const [trail, setTrail] = useState([]);
  useEffect(() => {
    setTrail((prev) => appendToTrail(prev, step, Date.now()));
  }, [step]);
  return trail;
}

/**
 * The trail after one label change. Pure, so the rules below can be proved
 * without a DOM — the reveal chain in the tutorial is the standing lesson on what
 * a stateful rule nobody can test costs later.
 *
 * @param {{label: string, startedAt: number, endedAt: number|null}[]} prev
 * @param {string|null} step the label now on screen.
 * @param {number} now
 */
export function appendToTrail(prev, step, now) {
  /**
   * ⚠️ A GAP IS NOT A STEP. The server clears the label between the last tool and
   * the first word of the reply, so `step` goes null mid-turn. Appending that
   * would put an empty row in the list; ignoring it leaves the last row running,
   * which is the truth — Blot is still working on that thing.
   */
  if (!step) return prev;
  const last = prev[prev.length - 1];
  /**
   * ⚠️ THE SAME LABEL AGAIN IS THE SAME WORK CONTINUING. The resting status is
   * re-sent after every tool result (see chatStreamUnified), so without this the
   * list grows a duplicate row on each one and a six-tool turn reads as twelve
   * steps, half of them repeats.
   */
  if (last && last.label === step && last.endedAt == null) return prev;
  const closed =
    last && last.endedAt == null ? [...prev.slice(0, -1), { ...last, endedAt: now }] : prev;
  return [...closed, { label: step, startedAt: now, endedAt: null }];
}

/**
 * The trail in the shape PipelineProgress already draws.
 *
 * ⚠️ REUSED RATHER THAN REBUILT. The build checklist has drawn ticked rows with
 * per-row seconds since it shipped, and a second set of row visuals would be two
 * things to keep in sync for no gain. Its `timings` are normally inferred from
 * status changes (see useStepTimings); the trail carries real timestamps, so they
 * are handed over directly instead.
 */
export function trailAsSteps(trail) {
  const steps = trail.map((entry) => ({
    label: entry.label,
    status: entry.endedAt == null ? "active" : "done",
  }));
  const timings = {};
  trail.forEach((entry, idx) => {
    timings[idx] =
      entry.endedAt == null
        ? { startedAt: entry.startedAt }
        : {
            startedAt: entry.startedAt,
            // Never show "0s" for a step that genuinely ran. Sub-second work
            // still happened, and a zero reads as a row that did nothing.
            duration: Math.max(1, Math.round((entry.endedAt - entry.startedAt) / 1000)),
          };
  });
  return { steps, timings };
}
