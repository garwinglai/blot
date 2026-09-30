"use client";

import { motion, AnimatePresence } from "motion/react";
import { CheckCircleIcon } from "@heroicons/react/24/outline";
import { formatStepTime } from "./stepTime";
import useFollowNewest from "./useFollowNewest";
import { groupSteps, parallelLabel } from "./stepGroups";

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
      // The row the list keeps in view (see useFollowNewest).
      data-follow={isActive || undefined}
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
 * A window that stays on the working step, with earlier steps a scroll up. It hugs its
 * rows until there are four, then holds at four. Rows that run at the same time sit together
 * under one "Running N in parallel" line (stepGroups).
 * ⚠️ The cap is four single-line rows (4 × 1.625rem + 3 × the 0.25rem gap), so a wrapped
 * label shows three. No scrollbar: the fade is what says there is more above.
 */
export default function PipelineProgress({ pipelineSteps, timings }) {
  // Changes when a row starts, which moves no height, so the list follows it without a resize.
  const workingIdx = pipelineSteps.findLastIndex((ps) => ps.status === "active");
  const { listProps, contentRef, scrolled } = useFollowNewest(workingIdx);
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
          /**
           * ⚠️ `overscroll-y-contain` IS LOAD-BEARING, AND WITHOUT IT THIS BOX COULD SILENTLY
           * COST THE OWNER THE WHOLE REPLY.
           *
           * This is a capped scroller sitting at the very bottom of the thread — exactly
           * under the cursor — and it is on screen for the beats that run MINUTES (the ads
           * and the build). Wheel up over it to re-read an earlier row and, the moment the
           * inner list hits its own top, the browser CHAINS the rest of that scroll to the
           * chat behind it. The chat only has to move a couple of pixels: useHomeScroll reads
           * any upward movement as the reader deliberately leaving, switches following off,
           * and three minutes later the finished ads land below the fold with nothing to say
           * they arrived. It looked like "some beats don't scroll" because only the long ones
           * show enough rows for this box to scroll at all.
           *
           * Containing the chain fixes it at the source: the checklist still scrolls, the
           * conversation behind it does not move, and follow mode is never touched by a
           * gesture the reader aimed at something else.
           */
          className="mt-2.5 max-h-[7.25rem] overflow-y-auto overscroll-y-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <div ref={contentRef} className="flex flex-col gap-1">
            {groupSteps(pipelineSteps).map((seg) => (seg.group ? (
              // Work that runs at the same time, shown as one batch so it never reads as stuck.
              <div key={`g${seg.items[0].idx}`} className="flex flex-col gap-1">
                <span className="text-[11px] leading-snug text-slate/70">{parallelLabel(seg.items)}</span>
                <div className="flex flex-col gap-1 border-l border-plum/25 pl-2.5">
                  {seg.items.map(({ ps, idx }) => <StepRow key={idx} ps={ps} idx={idx} timings={timings} />)}
                </div>
              </div>
            ) : (
              <StepRow key={seg.items[0].idx} ps={seg.items[0].ps} idx={seg.items[0].idx} timings={timings} />
            )))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
