"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  ChevronUpIcon,
  CheckCircleIcon,
  LightBulbIcon,
  Cog6ToothIcon,
  SparklesIcon,
} from "@heroicons/react/24/outline";

/** Phase icons: reasoning (LLM thinking), processing (tools/classify), generating (image pipeline) */
const PHASE_ICONS = {
  reasoning: LightBulbIcon,
  processing: Cog6ToothIcon,
  generating: SparklesIcon,
};

function getPhase(hasContent, step) {
  if (hasContent) return "reasoning";
  const s = (step || "").toLowerCase();
  const isGenerating =
    s.includes("generating") ||
    s.includes("remove") ||
    s.includes("place") ||
    s.includes("erase") ||
    s.includes("upscal") ||
    s.includes("typography");
  return isGenerating ? "generating" : "processing";
}

/**
 * ThinkingIndicator — shows thinking state + optional multi-step pipeline progress.
 *
 * @param {string} step - Current thinking label (e.g. "Generating image...")
 * @param {string} content - Expandable thinking content (streamed text)
 * @param {Array} pipelineSteps - Array of { label, status: "pending" | "active" | "done" }
 */
export default function ThinkingIndicator({ step, content, pipelineSteps = [] }) {
  const [expanded, setExpanded] = useState(true);
  const scrollRef = useRef(null);
  // Show text box only during LLM reasoning; hide once checklist (pipeline steps) appears
  const hasContent = content && content.length > 0 && pipelineSteps.length === 0;
  const hasPipeline = pipelineSteps.length > 0;
  const phase = getPhase(hasContent, step);
  const PhaseIcon = PHASE_ICONS[phase];

  // Step count: current active or first non-done, total = pipeline length
  const activeStepIndex = pipelineSteps.findIndex((ps) => ps.status === "active");
  const doneCount = pipelineSteps.filter((ps) => ps.status === "done").length;
  const currentStepNum = activeStepIndex >= 0 ? activeStepIndex + 1 : doneCount + 1;
  const totalSteps = pipelineSteps.length;

  // Auto-scroll to bottom as thinking streams in
  useEffect(() => {
    if (expanded && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [content, expanded]);

  return (
    <div className="py-3">
      {/* Header row: phase icon + glow-animated label/toggle + optional step count */}
      <div className="flex items-center gap-2">
        <PhaseIcon className="w-3.5 h-3.5 text-plum/80 shrink-0" aria-hidden />
        {hasContent ? (
          <button
            onClick={() => setExpanded((v) => !v)}
            className="flex items-center gap-1 text-xs hover:opacity-80 transition-opacity"
          >
            <span className="nav-glow-text !font-medium !text-xs">Thinking</span>
            <ChevronUpIcon className="w-3 h-3 text-plum transition-transform" style={{ transform: expanded ? "none" : "rotate(180deg)" }} />
          </button>
        ) : (
          <AnimatePresence mode="wait">
            <motion.span
              key={step || "thinking"}
              initial={{ opacity: 0, x: -4 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 4 }}
              transition={{ duration: 0.2 }}
              className="nav-glow-text !font-medium !text-xs flex items-center gap-2"
            >
              {step || "Thinking"}
              {hasPipeline && totalSteps > 1 && (
                <span className="text-slate/50 font-normal">Step {currentStepNum} of {totalSteps}</span>
              )}
            </motion.span>
          </AnimatePresence>
        )}
      </div>

      {/* Pipeline step progress list — shows classify → execution steps → finishing */}
      <AnimatePresence>
        {hasPipeline && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="mt-2 flex flex-col gap-1 max-h-48 overflow-y-auto"
          >
            {pipelineSteps.map((ps, idx) => (
              <motion.div
                key={idx}
                initial={{ opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.05, duration: 0.15 }}
                className="flex items-center gap-2"
              >
                {/* Status indicator */}
                {ps.status === "done" ? (
                  <CheckCircleIcon className="w-3.5 h-3.5 text-grape shrink-0" />
                ) : ps.status === "active" ? (
                  <motion.div
                    className="w-3.5 h-3.5 rounded-full border-2 border-plum border-t-transparent shrink-0"
                    animate={{ rotate: 360 }}
                    transition={{ duration: 0.8, repeat: Infinity, ease: "linear" }}
                  />
                ) : (
                  <div className="w-3.5 h-3.5 rounded-full border border-slate/30 shrink-0" />
                )}

                {/* Step label */}
                <span
                  className={`text-xs leading-tight ${
                    ps.status === "done"
                      ? "text-slate/60"
                      : ps.status === "active"
                        ? "text-paper/90 font-medium"
                        : "text-slate/40"
                  }`}
                >
                  {ps.label}
                </span>
              </motion.div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Expandable thinking content */}
      <AnimatePresence>
        {hasContent && expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="overflow-hidden"
          >
            <div
              ref={scrollRef}
              className="mt-2 max-h-40 overflow-y-auto rounded-lg bg-silver/20 border border-silver/30 px-3 py-2 text-xs text-slate/70 leading-relaxed whitespace-pre-wrap"
            >
              {content}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
