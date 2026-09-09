"use client";

import { motion } from "motion/react";
import { LockClosedIcon } from "@heroicons/react/24/solid";
import { useTutorial } from "@/contexts/TutorialContext";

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
 * ⚠️ NO STEP COUNTER. It had an "n/8" chip, on the reasoning that a lock without
 * a length reads as a wall. In practice it was a second number competing with the
 * sentence beside it, and the chat below already shows exactly where the owner is
 * — the transcript IS the progress bar. One statement, no scoreboard.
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
      <span className="text-[13px] font-medium text-ink">Welcome tutorial</span>
      <span className="text-[13px] text-slate">Complete to unlock your agent</span>
    </motion.div>
  );
}
