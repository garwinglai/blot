"use client";

import { useEffect, useState } from "react";

/**
 * Everything this turn has been through, in order, with how long each part took.
 *
 * Blot reports what it is doing — a written label per tool, plus the beat line
 * while it reasons between them (see beatStatusLabel) — but only one label is
 * ever on screen at a time, so this keeps the ones that came before instead of
 * letting each new one overwrite the last.
 *
 * ⚠️ Derived from the label prop, not from new state anywhere else. The indicator
 * is already handed every label change, so the history is free here.
 *
 * Resets with the turn: the indicator is rendered only while a turn is in
 * flight, so it unmounts when the answer lands and remounts on the next one.
 * Nothing to clear, and no way for one turn's trail to bleed into the next.
 *
 * `initial` starts the trail at the moment the turn was sent, before the server's first
 * label arrives, so the time spent waiting for it is part of the record rather than
 * missing from it.
 *
 * @param {string|null} step the label on screen right now.
 * @param {{initial?: string|null}} [options]
 * @returns {{label: string, startedAt: number, endedAt: number|null}[]}
 */
export default function useThinkingTrail(step, { initial = null } = {}) {
  const [trail, setTrail] = useState(() => (initial ? [{ label: initial, startedAt: Date.now(), endedAt: null }] : []));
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
   * ⚠️ A gap is not a step. The server clears the label between the last tool and
   * the first word of the reply, so `step` goes null mid-turn. Appending that
   * would put an empty row in the list; ignoring it leaves the last row running,
   * which is the truth — Blot is still working on that thing.
   */
  if (!step) return prev;
  const last = prev[prev.length - 1];
  /**
   * ⚠️ The same label again is the same work continuing. The resting status is
   * re-sent after every tool result (see chatStreamUnified), so without this the
   * list grows a duplicate row on each one.
   */
  if (last && last.label === step && last.endedAt == null) return prev;
  const closed =
    last && last.endedAt == null ? [...prev.slice(0, -1), { ...last, endedAt: now }] : prev;
  return [...closed, { label: step, startedAt: now, endedAt: null }];
}

/**
 * The trail in the shape PipelineProgress already draws.
 *
 * ⚠️ Reused rather than rebuilt, so there is one set of row visuals to keep in
 * sync, not two. `timings` is normally inferred from status changes (see
 * useStepTimings); the trail carries real timestamps, so they are handed over
 * directly instead.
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
        : { startedAt: entry.startedAt, durationMs: entry.endedAt - entry.startedAt };
  });
  return { steps, timings };
}

/**
 * The steps a checklist came after: everything in the trail before the label that was on
 * screen when the checklist started. Shown above the checklist, so the list covers the
 * same time as the clock in its header instead of only the part since the list appeared.
 *
 * @param {{label: string, startedAt: number, endedAt: number|null}[]} trail
 * @param {string|null} runLabel the header label when the checklist's run began.
 */
export function stepsBefore(trail, runLabel) {
  const at = runLabel ? trail.findLastIndex((entry) => entry.label === runLabel) : -1;
  return at > 0 ? trail.slice(0, at) : [];
}
