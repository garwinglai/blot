"use client";

import { motion } from "motion/react";
import { LockClosedIcon } from "@heroicons/react/24/solid";
import { useTutorial } from "@/contexts/TutorialContext";
import TutorialStepDots from "./TutorialStepDots";

/**
 * Top centre, while the walkthrough is running: what this screen is, and why the
 * rest of the account is shut.
 *
 * ⚠️ IT TAKES THE TRIAL COUNTDOWN'S SLOT AND THE COUNTDOWN STANDS DOWN. Both are
 * fixed to the same corner at z-50, and "6 days left on your trial" arriving in
 * the first thirty seconds of an account — over a workspace the owner cannot use
 * yet — is a deadline attached to something they have not been allowed to try.
 * The clock does not start mattering until they can spend against it, so the
 * countdown comes back the moment the tutorial ends. See TrialCountdownPill.
 *
 * ⚠️ A ROW OF DOTS, NOT A COUNTER, AND THE DISTINCTION IS WHY THIS CAME BACK.
 * There WAS an "n/8" chip here and it was removed for being a second number
 * competing with the sentence beside it. That was right about the number and
 * wrong about the need: a lock with no length reads as a wall, and the transcript
 * only shows where you are once you scroll it. Dots answer both at a glance and
 * ask nobody to read a figure. Owner's call 2026-09-10. See TutorialStepDots.
 *
 * ⚠️ THE SUBTITLE HIDES BELOW `sm`, THE DOTS NEVER DO. Something had to give at
 * narrow widths once the row was added, and of the two the dots are the part that
 * cannot be reconstructed from anywhere else on screen. The lock icon already
 * says the account is shut, so the sentence explaining it is the reprise.
 */
export default function TutorialTitlePill() {
  const { active } = useTutorial();
  if (!active) return null;

  return (
    <motion.div
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
      className="fixed top-3 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 rounded-full
        border border-slate/25 bg-raised px-3.5 py-1.5 shadow-sm"
      role="status"
    >
      <LockClosedIcon className="h-3.5 w-3.5 shrink-0 text-plum" aria-hidden="true" />
      <span className="shrink-0 text-[13px] font-medium text-ink">Welcome tutorial</span>

      <span aria-hidden="true" className="hidden h-3 w-px shrink-0 bg-slate/25 sm:block" />
      <TutorialStepDots />
    </motion.div>
  );
}
