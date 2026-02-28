import { useState, useEffect } from "react";

/** Tracks start time and duration for each pipeline step. */
export default function useStepTimings(pipelineSteps) {
  const [timings, setTimings] = useState({});
  const [, setTick] = useState(0);

  useEffect(() => {
    setTimings((prev) => {
      const next = { ...prev };
      pipelineSteps.forEach((ps, idx) => {
        const was = prev[idx];
        if (ps.status === "active") {
          if (!was?.startedAt) next[idx] = { startedAt: Date.now() };
        } else if (ps.status === "done" && was?.startedAt && !was?.duration) {
          next[idx] = { ...was, duration: Math.round((Date.now() - was.startedAt) / 1000) };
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
