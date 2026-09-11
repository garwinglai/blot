"use client";

import { motion } from "motion/react";
import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { useTutorial } from "@/contexts/TutorialContext";
import { STEP_CONTINUE, continueKeyFor } from "@/lib/tutorial/tutorialSteps";

/**
 * The pause between one section and the next.
 *
 * ⚠️ IT EXISTS BECAUSE FINISHING A STEP USED TO START THE NEXT ONE IN THE SAME
 * BREATH. Opening Brand revealed the Brand debrief and the whole Creatives block
 * together, so an owner who wanted to actually read their brand kit was doing it
 * underneath a paragraph introducing a different panel. The walkthrough now says
 * its piece and then waits to be released. Owner's call 2026-09-10.
 *
 * ⚠️ IT IS NOT A STEP AND MUST NEVER BECOME ONE. No dot in the progress row, no
 * entry in TUTORIAL_STEPS, nothing unlocked. It writes one `<id>_continue` key so
 * the release survives a reload, and that is the whole of its footprint.
 *
 * ⚠️ IT NAMES THE DESTINATION RATHER THAN SAYING "NEXT". A Next button beside a
 * panel somebody is still reading asks them to give something up for nothing.
 * Naming where it goes is what turns it into a choice they can decline for a
 * minute. The labels live in STEP_CONTINUE, beside the gate they open.
 *
 * ⚠️ IT DISAPPEARS ONCE PRESSED, RATHER THAN TICKING. Every other row in this
 * transcript is a task that stays on screen with a check against it, because the
 * owner did something worth recording. This is a door: leaving a used one behind
 * would put a permanently satisfied button between two sections forever, in a
 * transcript that lives in the chat library.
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
