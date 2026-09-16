"use client";

import { motion, AnimatePresence } from "motion/react";
import { CheckCircleIcon } from "@heroicons/react/24/outline";
import { formatStepTime } from "./stepTime";
import useFollowNewest from "./useFollowNewest";

/** Older rows dissolve into the card's top edge instead of being cut by it. */
const TOP_FADE = "linear-gradient(to bottom, transparent, #000 1.5rem)";

function StepRow({ ps, idx, timings }) {
  const t = timings[idx];
  const time =
    ps.status === "done" && t?.durationMs != null
      ? formatStepTime(t.durationMs)
      : ps.status === "active" && t?.startedAt
        ? `${Math.max(0, Math.floor((Date.now() - t.startedAt) / 1000))}s`
        : null;
  const isDone = ps.status === "done";
  const isActive = ps.status === "active";

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.15 }}
      // No fill bar on the active row — the spinner + ink label carry it. One
      // accent (plum) throughout: done check, active spinner. Clean, not loud.
      className="flex items-center gap-2.5 min-h-[1.625rem]"
    >
      <span className="flex items-center justify-center w-3.5 h-3.5 shrink-0">
        {isDone ? (
          <CheckCircleIcon className="w-3.5 h-3.5 text-plum" />
        ) : isActive ? (
          <motion.span
            className="block w-3 h-3 rounded-full border-2 border-plum border-t-transparent"
            animate={{ rotate: 360 }}
            transition={{ duration: 0.8, repeat: Infinity, ease: "linear" }}
          />
        ) : (
          <span className="block w-[7px] h-[7px] rounded-full border border-slate/25" />
        )}
      </span>
      <span
        className={`text-xs leading-snug min-w-0 flex-1 ${
          isActive ? "text-ink font-medium" : "text-slate"
        }`}
      >
        {ps.label}
      </span>
      {time != null && (
        <span className="text-[11px] tabular-nums text-slate/40 shrink-0">{time}</span>
      )}
    </motion.div>
  );
}

/**
 * A window four rows tall that stays on the newest step, with earlier steps a scroll up.
 * ⚠️ The height is four single-line rows (4 × 1.625rem + 3 × the 0.25rem gap), so a
 * wrapped label shows three. No scrollbar: the fade is what says there is more above.
 *
 * `holdHeight` keeps those four rows of room from the first step, so a card the owner is
 * reading doesn't grow under them as steps arrive. Without it the window only caps, for a
 * wait that shows one step.
 */
export default function PipelineProgress({ pipelineSteps, timings, holdHeight = false }) {
  const { listProps, contentRef, scrolled } = useFollowNewest();
  return (
    <AnimatePresence>
      {pipelineSteps.length > 0 && (
        <motion.div
          {...listProps}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          style={scrolled ? { maskImage: TOP_FADE, WebkitMaskImage: TOP_FADE } : undefined}
          className={`mt-2.5 ${holdHeight ? "h-[7.25rem]" : "max-h-[7.25rem]"} overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`}
        >
          <div ref={contentRef} className="flex flex-col gap-1">
            {pipelineSteps.map((ps, idx) => (
              <StepRow key={idx} ps={ps} idx={idx} timings={timings} />
            ))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
