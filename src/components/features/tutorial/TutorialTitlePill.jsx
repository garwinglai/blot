"use client";

import { motion } from "motion/react";
import { LockClosedIcon } from "@heroicons/react/24/solid";
import { useTutorial } from "@/contexts/TutorialContext";
import TutorialStepDots from "./TutorialStepDots";

/**
 * Top centre, while the walkthrough is running: what this screen is, and why the
 * rest of the account is shut.
 *
 * ⚠️ Shares TrialCountdownPill's fixed top-centre slot at z-50. The countdown
 * stands down while this shows, since a trial deadline means nothing over a
 * workspace the owner cannot use yet, and returns once the tutorial ends.
 *
 * The dots (TutorialStepDots) give the lock a length instead of a bare number.
 *
 * The subtitle hides below `sm`; the dots never do, since the lock icon alone
 * does not say where the owner is in the walkthrough.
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
