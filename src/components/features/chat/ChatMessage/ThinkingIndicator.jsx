"use client";

import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ChevronUpIcon, CheckCircleIcon } from "@heroicons/react/24/outline";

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

  // Auto-scroll to bottom as thinking streams in
  useEffect(() => {
    if (expanded && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [content, expanded]);

  return (
    <div className="py-3">
      {/* Header row: glow-animated label/toggle */}
      <div className="flex items-center">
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
              className="nav-glow-text !font-medium !text-xs"
            >
              {step || "Thinking"}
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
