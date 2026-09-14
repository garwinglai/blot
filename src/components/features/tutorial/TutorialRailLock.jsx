"use client";

import { AnimatePresence, motion } from "motion/react";
import { BlotLockMark } from "@/components/ui";
import { useTutorial } from "@/contexts/TutorialContext";
import { FEATURE } from "@/lib/tutorial/tutorialSteps";

/**
 * One statement over the whole left nav while the welcome tutorial has it shut.
 * Same mark as the composer's lock (see BlotLockMark), so the two read as one gate.
 *
 * ⚠️ It lifts when the rail unlocks, not when the tutorial ends. Later steps ask
 * the owner to open panels from this nav. Rows still gated stay dimmed underneath.
 *
 * ⚠️ It must never cover the account row, where sign out and billing live. That
 * row carries `relative z-20` in AppRail to sit above this overlay.
 */
export default function TutorialRailLock() {
  const { active, settling, isUnlocked } = useTutorial();
  /**
   * ⚠️ Settling shows it too. AppRail treats settling as locked, so without the
   * same condition here the rail would be dimmed with nothing saying why. The two
   * must move together.
   */
  const show = (active || settling) && !isUnlocked(FEATURE.RAIL);

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: "easeOut" }}
          // Full height, centred both ways. The account row lifts itself above
          // this (see above). cursor-not-allowed plus real pointer events, so a
          // click on the nav lands on the explanation rather than on a dead
          // button underneath it.
          className="absolute inset-0 z-10 flex cursor-not-allowed flex-col
            items-center justify-center gap-2 bg-sand/80 px-2 backdrop-blur-[2px]"
          role="note"
        >
          <BlotLockMark size={30} />
          {/* The rail cannot expand while this is up, so the copy must fit the
              collapsed width. */}
          <p className="text-center text-[10px] font-medium leading-tight text-slate">
            Locked
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
