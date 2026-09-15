import { useEffect, useRef, useState } from "react";
import useStepTimings from "./useStepTimings";
import { trailAsSteps } from "./useThinkingTrail";

/** One empty list for every render without a checklist, so the timers' effect doesn't rerun on a new [] each time. */
const NO_ROWS = [];

/**
 * One list for the whole turn: every status Blot has shown, with a checklist's rows in
 * the place of the step that ran it.
 *
 * A checklist is cleared from the chat's state once it finishes (so a finished one never
 * sits next to the answer), and the steps around it live in the trail. Drawn separately
 * they were two lists, one replacing the other: the research rows, then a shorter recap
 * that named "Researching your business" again. Here a finished checklist is kept, and
 * the steps after it are added underneath.
 */
export default function useTurnList({ step, pipelineSteps, trail }) {
  const live = pipelineSteps?.length ? pipelineSteps : NO_ROWS;
  const liveTimings = useStepTimings(live);
  const [finished, setFinished] = useState([]);
  const current = useRef(null);
  const runId = live[0]?.runId ?? null;

  useEffect(() => {
    const prev = current.current;
    if (!live.length) {
      if (prev) setFinished((runs) => [...runs, prev]);
      current.current = null;
      return;
    }
    const sameRun = prev && prev.id === runId;
    if (prev && !sameRun) setFinished((runs) => [...runs, prev]);
    current.current = { id: runId, label: sameRun ? prev.label : step, steps: live, timings: liveTimings };
  }, [live, runId, liveTimings, step]);

  const runs = live.length
    ? [...finished, { label: current.current?.id === runId ? current.current.label : step, steps: live, timings: liveTimings }]
    : finished;
  return turnRows(trail, runs);
}

/**
 * The rows, in order. A run replaces the trail step whose label was on screen when it
 * started. A run with no such step (it began before any label) goes after the rest. Pure.
 *
 * @param {{label: string, startedAt: number, endedAt: number|null}[]} trail
 * @param {{label: string|null, steps: object[], timings: object}[]} runs
 */
export function turnRows(trail, runs) {
  const steps = [];
  const timings = {};
  const add = (row, timing) => {
    if (timing) timings[steps.length] = timing;
    steps.push(row);
  };
  const addRun = (run) => run.steps.forEach((row, i) => add(row, run.timings?.[i]));

  const own = trailAsSteps(trail);
  const unplaced = [];
  let next = 0;
  trail.forEach((entry, i) => {
    // A run whose step never shows up from here on has nowhere to go but the end.
    while (runs[next] && !trail.slice(i).some((e) => e.label === runs[next].label)) unplaced.push(runs[next++]);
    if (runs[next]?.label !== entry.label) return add(own.steps[i], own.timings[i]);
    while (runs[next]?.label === entry.label) addRun(runs[next++]);
    return undefined;
  });
  [...unplaced, ...runs.slice(next)].forEach(addRun);
  return { steps, timings };
}
