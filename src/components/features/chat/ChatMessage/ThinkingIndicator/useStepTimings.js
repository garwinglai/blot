import { useState, useEffect, useRef } from "react";

/** Tracks start time and duration for each pipeline step. */
export default function useStepTimings(pipelineSteps) {
  const [timings, setTimings] = useState({});
  const [, setTick] = useState(0);
  const lastRunRef = useRef(undefined);

  useEffect(() => {
    // Timings are keyed by step index, so a SECOND checklist in the same turn
    // (generate an image, then upscale it) would inherit the first run's start
    // time and count seconds from the wrong zero. The emitter stamps each run
    // with a runId; a new one starts the clocks over.
    const runId = pipelineSteps[0]?.runId ?? null;
    const isNewRun = lastRunRef.current !== runId;
    lastRunRef.current = runId;
    setTimings((prev) => {
      const next = isNewRun ? {} : { ...prev };
      pipelineSteps.forEach((ps, idx) => {
        // Read from `next`, not `prev` — on a new run the carried-over start
        // time is exactly what we just dropped, and reading it back would keep
        // the old clock (or leave the row with no timer at all).
        const was = next[idx];
        if (ps.status === "active") {
          if (!was?.startedAt) next[idx] = { startedAt: Date.now() };
        } else if (ps.status === "done" && was?.durationMs == null) {
          // The emitter's own measurement wins: several rows can start and finish inside
          // one network chunk, where this clock would see no time pass at all.
          if (ps.ms != null) next[idx] = { ...was, durationMs: ps.ms };
          else if (was?.startedAt) next[idx] = { ...was, durationMs: Date.now() - was.startedAt };
        }
      });
      return next;
    });
  }, [pipelineSteps]);

  // Tick every second for active step counter
  useEffect(() => {
    const activeIdx = pipelineSteps.findIndex((ps) => ps.status === "active");
    if (activeIdx < 0) return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [pipelineSteps]);

  return timings;
}
