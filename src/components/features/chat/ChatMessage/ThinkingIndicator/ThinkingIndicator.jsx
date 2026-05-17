"use client";

import { useState, useEffect, useRef } from "react";
import { ChevronUpIcon } from "@heroicons/react/24/outline";
import { BlotMascot } from "@/components/ui/Icons";
import { ALL_PHRASES, PLAN_PHRASES } from "@/lib/ai/shared/thinkingPhrases";
import ThinkingContent from "./ThinkingContent";
import PipelineProgress from "./PipelineProgress";
import useStepTimings from "./useStepTimings";

const CYCLE_INTERVAL_MS = 3000;

/**
 * ThinkingIndicator — shows cycling quirky phrases while AI is thinking.
 *
 * @param {string} step - Current thinking label (e.g. "Generating image...")
 * @param {string} content - Expandable thinking content (streamed text)
 * @param {boolean} cycling - When true, rotate through quirky phrases (main chat only)
 */
function PipelineStepsBlock({ pipelineSteps }) {
  const timings = useStepTimings(pipelineSteps);
  const totalSteps = pipelineSteps.length;
  const activeIdx = pipelineSteps.findIndex((ps) => ps.status === "active");
  const doneCount = pipelineSteps.filter((ps) => ps.status === "done").length;
  const currentStepNum = activeIdx >= 0 ? activeIdx + 1 : Math.min(doneCount + 1, totalSteps);

  return (
    <div className="mt-2">
      {totalSteps > 1 && (
        <p className="text-xs text-paper/90 font-medium mb-1">
          Step {currentStepNum} of {totalSteps}
        </p>
      )}
      <PipelineProgress pipelineSteps={pipelineSteps} timings={timings} />
    </div>
  );
}

export default function ThinkingIndicator({
  step,
  content,
  cycling = false,
  pipelineSteps,
}) {
  const [expanded, setExpanded] = useState(true);
  const [cycledPhrase, setCycledPhrase] = useState(null);
  const cycleTimerRef = useRef(null);

  const hasContent = content && content.length > 0;
  const hasPipeline = pipelineSteps?.length > 0;

  // Pick phrase pool: plan-specific when generating a campaign plan, general otherwise
  const isPlanStep = step && /plan|campaign plan|campaign strategy/i.test(step);
  const phrasePool = isPlanStep ? PLAN_PHRASES : ALL_PHRASES;

  // Cycle through phrases every 3s when active
  useEffect(() => {
    if (!cycling) {
      clearInterval(cycleTimerRef.current);
      setCycledPhrase(null);
      return;
    }
    cycleTimerRef.current = setInterval(() => {
      setCycledPhrase(phrasePool[Math.floor(Math.random() * phrasePool.length)]);
    }, CYCLE_INTERVAL_MS);
    return () => clearInterval(cycleTimerRef.current);
  }, [cycling, phrasePool]);

  // Reset cycle timer when step changes from backend
  useEffect(() => {
    if (step && cycling) {
      setCycledPhrase(null);
      clearInterval(cycleTimerRef.current);
      cycleTimerRef.current = setInterval(() => {
        setCycledPhrase(phrasePool[Math.floor(Math.random() * phrasePool.length)]);
      }, CYCLE_INTERVAL_MS);
    }
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  const displayPhrase = cycledPhrase || step || "Pondering...";

  return (
    <div className="py-3">
      <div className="flex items-center gap-2">
        <BlotMascot className="w-3.5 h-3.5 shrink-0" />
        {hasContent ? (
          <button
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-1 text-xs hover:opacity-80 transition-opacity"
          >
            <span className="nav-glow-text !font-semibold !text-xs">
              {displayPhrase} <span className="text-slate/50 font-normal">(thinking)</span>
            </span>
            <ChevronUpIcon
              className="w-3 h-3 text-plum transition-transform"
              style={{ transform: expanded ? "none" : "rotate(180deg)" }}
            />
          </button>
        ) : (
          <span className="nav-glow-text !font-semibold !text-xs">{displayPhrase}</span>
        )}
      </div>

      {hasPipeline && <PipelineStepsBlock pipelineSteps={pipelineSteps} />}
      {!hasPipeline && hasContent && <ThinkingContent content={content} expanded={expanded} />}
    </div>
  );
}
