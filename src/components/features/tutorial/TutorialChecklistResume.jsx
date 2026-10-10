"use client";

import { motion } from "motion/react";
import { CHECKLIST_COPY } from "@/lib/tutorial/tutorialScript";

/**
 * Back into the tutorial, for someone who skipped it (or left it by starting a
 * new chat) with a task still to do. Below the list and outside its collapse, so
 * folding the list away never hides the way back.
 */
export default function TutorialChecklistResume({ onResume }) {
  return (
    <motion.div layout="position" className="border-t border-slate/15 px-3 py-2">
      <button
        type="button"
        onClick={onResume}
        className="w-full rounded-md px-2 py-1.5 text-[12px] font-medium text-plum transition-colors hover:bg-plum/10"
      >
        {CHECKLIST_COPY.resume}
      </button>
    </motion.div>
  );
}
