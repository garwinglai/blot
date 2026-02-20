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

const EMPTY_PIPELINE = [];

/** { [stepIndex]: { startedAt: number, duration?: number } } */
function useStepTimings(pipelineSteps) {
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

/** Phase icons: reasoning (LLM thinking), processing (tools/constraint steps), generating (future: image execution) */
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
export default function ThinkingIndicator({ step, content, pipelineSteps = EMPTY_PIPELINE }) {
  const [expanded, setExpanded] = useState(true);
  const scrollRef = useRef(null);
  const stepTimings = useStepTimings(pipelineSteps);
  // Show text box only during LLM reasoning; hide once checklist (pipeline steps) appears
  const hasContent = content && content.length > 0 && pipelineSteps.length === 0;
  const hasPipeline = pipelineSteps.length > 0;
  const phase = getPhase(hasContent, step);
  const PhaseIcon = PHASE_ICONS[phase];

  // Step count: current active or first non-done, total = pipeline length.
  // When all done, show last step (not doneCount+1 which would exceed totalSteps)
  const totalSteps = pipelineSteps.length;
  const activeStepIndex = pipelineSteps.findIndex((ps) => ps.status === "active");
  const doneCount = pipelineSteps.filter((ps) => ps.status === "done").length;
  const currentStepNum =
    activeStepIndex >= 0 ? activeStepIndex + 1 : Math.min(doneCount + 1, totalSteps);

  // Auto-scroll to bottom as thinking streams in
  useEffect(() => {
    if (expanded && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [content, expanded]);

  return (
    <div className="py-3">
      {/* Header row: phase icon + label. When pipeline visible, show only step count (no duplicate step name) */}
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
        ) : hasPipeline ? (
          <span className="nav-glow-text !font-medium !text-xs text-paper/90">
            {totalSteps > 1 ? `Step ${currentStepNum} of ${totalSteps}` : step || "Preparing..."}
          </span>
        ) : (
          <AnimatePresence mode="wait">
            <motion.span
              key={step || "thinking"}
              initial={{ opacity: 0, x: -4 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 4 }}
              transition={{ duration: 0.2 }}
              className="nav-glow-text !font-medium !text-xs"
            >
              {step || "Thinking"}
            </motion.span>
          </AnimatePresence>
        )}
      </div>

      {/* Pipeline step progress list — each step: icon and label on same row, active row visually grouped */}
      <AnimatePresence>
        {hasPipeline && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="mt-2 flex flex-col gap-0.5 max-h-48 overflow-y-auto"
          >
            {pipelineSteps.map((ps, idx) => {
              const t = stepTimings[idx];
              const seconds =
                ps.status === "done" && t?.duration != null
                  ? t.duration
                  : ps.status === "active" && t?.startedAt
                    ? Math.max(0, Math.floor((Date.now() - t.startedAt) / 1000))
                    : null;
              return (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: idx * 0.05, duration: 0.15 }}
                  className={`flex items-center gap-2.5 min-h-[1.5rem] px-2 py-1 -mx-2 rounded-md ${
                    ps.status === "active" ? "bg-plum/20" : ""
                  }`}
                >
                  {/* Status indicator — same row as label, aligned left */}
                  <span className="flex items-center justify-center w-[14px] h-[14px] shrink-0">
                    {ps.status === "done" ? (
                      <CheckCircleIcon className="w-3.5 h-3.5 text-grape" />
                    ) : ps.status === "active" ? (
                      <motion.span
                        className="block w-3.5 h-3.5 rounded-full border-2 border-plum border-t-transparent"
                        animate={{ rotate: 360 }}
                        transition={{ duration: 0.8, repeat: Infinity, ease: "linear" }}
                      />
                    ) : (
                      <span className="block w-3.5 h-3.5 rounded-full border border-slate/30" />
                    )}
                  </span>
                  <span
                    className={`text-xs leading-snug min-w-0 flex-1 ${
                      ps.status === "done"
                        ? "text-slate/60"
                        : ps.status === "active"
                          ? "text-ink font-semibold"
                          : "text-slate/40"
                    }`}
                  >
                    {ps.label}
                  </span>
                  {seconds != null && (
                    <span
                      className={`text-[11px] tabular-nums shrink-0 ${
                        ps.status === "active" ? "text-plum/90 font-medium" : "text-slate/50"
                      }`}
                    >
                      {seconds}s
                    </span>
                  )}
                </motion.div>
              );
            })}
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
