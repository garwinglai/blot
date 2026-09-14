"use client";

import { motion } from "motion/react";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { useTutorial } from "@/contexts/TutorialContext";
import { STEP_CONTINUE, continueKeyFor } from "@/lib/tutorial/tutorialSteps";

/**
 * The pause between one section and the next: a step's own debrief renders
 * fully, then waits to be released rather than starting the next section in
 * the same breath.
 *
 * It is not a step and must never become one: no dot in the progress row,
 * no entry in TUTORIAL_STEPS, nothing unlocked. It writes one
 * `<id>_continue` key so the release survives a reload.
 *
 * It names the destination rather than saying "Next", which turns it into a
 * choice the owner can decline for a minute rather than a demand to give up
 * what they are reading. The labels live in STEP_CONTINUE, beside the gate
 * they open.
 *
 * It disappears once pressed, rather than ticking: this is a door, not a
 * task, and leaving a used one behind would put a permanently satisfied
 * button between two sections forever in a transcript that stays in the
 * chat library.
 */
export default function TutorialContinueRow({ stepId }) {
  const { progress, markDone } = useTutorial();
  const label = STEP_CONTINUE[stepId];
  const key = continueKeyFor(stepId);
  if (!label || !key || progress?.done?.[key]) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, ease: [0.25, 0.1, 0.25, 1] }}
      className="mt-3"
    >
      <button
        type="button"
        onClick={() => markDone(key)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate/25 bg-raised
          px-3 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-slate/5"
      >
        {label}
        <ArrowRightIcon className="h-3.5 w-3.5 shrink-0 text-slate" aria-hidden="true" />
      </button>
    </motion.div>
  );
}
