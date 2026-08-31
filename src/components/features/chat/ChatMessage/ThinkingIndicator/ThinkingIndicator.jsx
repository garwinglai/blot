"use client";

import { useState, useEffect, useRef } from "react";
import { BlotMascot } from "@/components/ui/Icons";
import { ALL_PHRASES, PLAN_PHRASES, pickFromPool } from "@/lib/ai/shared/thinkingPhrases";
import PipelineProgress from "./PipelineProgress";
import useStepTimings from "./useStepTimings";

const CYCLE_INTERVAL_MS = 3000;

/**
 * ThinkingIndicator — shows cycling quirky phrases while AI is thinking.
 *
 * ⚠️ IT NO LONGER SHOWS THE REASONING ITSELF. There used to be an expandable
 * gray box streaming the model's raw thinking above every reply. It was Blot's
 * working-out rather than its answer: half-formed sentences naming internal
 * tools ("let me call map_pixel_events"), which reads as plumbing, not thought.
 * The reasoning still happens and still shapes the answer — it just stays on the
 * server now, and never crosses the wire (see chatStreamUnified's
 * reasoning-delta branch). This line is the whole status read.
 *
 * @param {string} step - Current thinking label (e.g. "Generating image...")
 * @param {boolean} cycling - When true, rotate through quirky phrases (main chat only)
 */
function PipelineStepsBlock({ pipelineSteps }) {
  const timings = useStepTimings(pipelineSteps);
  // The step list IS the progress read — no "Step X of Y" counter on top of it.
  return <PipelineProgress pipelineSteps={pipelineSteps} timings={timings} />;
}

export default function ThinkingIndicator({
  step,
  cycling = false,
  pipelineSteps,
}) {
  const [cycledPhrase, setCycledPhrase] = useState(null);
  const cycleTimerRef = useRef(null);

  const hasPipeline = pipelineSteps?.length > 0;

  // Pick phrase pool: plan-specific when generating a campaign plan, general otherwise
  const isPlanStep = step && /plan|campaign plan|campaign strategy/i.test(step);
  const phrasePool = isPlanStep ? PLAN_PHRASES : ALL_PHRASES;

  // Cycle through phrases every 3s when active. `pickFromPool` draws without
  // replacement, so a long wait walks the whole pool before any phrase comes back
  // around — the thing that makes the wait feel like progress instead of a loop.
  useEffect(() => {
    if (!cycling) {
      clearInterval(cycleTimerRef.current);
      setCycledPhrase(null);
      return;
    }
    cycleTimerRef.current = setInterval(() => {
      setCycledPhrase(pickFromPool(phrasePool));
    }, CYCLE_INTERVAL_MS);
    return () => clearInterval(cycleTimerRef.current);
  }, [cycling, phrasePool]);

  // Reset cycle timer when step changes from backend
  useEffect(() => {
    if (step && cycling) {
      setCycledPhrase(null);
      clearInterval(cycleTimerRef.current);
      cycleTimerRef.current = setInterval(() => {
        setCycledPhrase(pickFromPool(phrasePool));
      }, CYCLE_INTERVAL_MS);
    }
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  // While the build checklist is up, the list carries the status — so hold a
  // calm, static header instead of the randomly-cycling phrase (two competing
  // "working…" signals read as noise). Cycling stays for normal thinking turns.
  const displayPhrase = hasPipeline
    ? step || "Building your plan"
    : cycledPhrase || step || "Pondering...";

  return (
    <div className="py-3">
      <div className="flex items-center gap-2">
        <BlotMascot className="w-3.5 h-3.5 shrink-0" />
        <span className="brand-sweep-text font-semibold text-xs">{displayPhrase}</span>
      </div>

      {hasPipeline && <PipelineStepsBlock pipelineSteps={pipelineSteps} />}
    </div>
  );
}
