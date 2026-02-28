"use client";

import { motion, AnimatePresence } from "motion/react";
import { CheckCircleIcon } from "@heroicons/react/24/outline";

function StepRow({ ps, idx, timings }) {
  const t = timings[idx];
  const seconds =
    ps.status === "done" && t?.duration != null
      ? t.duration
      : ps.status === "active" && t?.startedAt
        ? Math.max(0, Math.floor((Date.now() - t.startedAt) / 1000))
        : null;

  return (
    <motion.div
      initial={{ opacity: 0, x: -6 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: idx * 0.05, duration: 0.15 }}
      className={`flex items-center gap-2.5 min-h-[1.5rem] px-2 py-1 -mx-2 rounded-md ${
        ps.status === "active" ? "bg-plum/20" : ""
      }`}
    >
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
}

export default function PipelineProgress({ pipelineSteps, timings }) {
  return (
    <AnimatePresence>
      {pipelineSteps.length > 0 && (
        <motion.div
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: "auto", opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="mt-2 flex flex-col gap-0.5 max-h-48 overflow-y-auto"
        >
          {pipelineSteps.map((ps, idx) => (
            <StepRow key={idx} ps={ps} idx={idx} timings={timings} />
          ))}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
