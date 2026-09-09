"use client";

import { AnimatePresence, motion } from "motion/react";
import { BlotLockMark } from "@/components/ui";
import { useTutorial } from "@/contexts/TutorialContext";
import { FEATURE } from "@/lib/tutorial/tutorialSteps";

/**
 * One statement over the whole left nav while the welcome tutorial has it shut.
 *
 * ⚠️ ONE OVERLAY, NOT SIX PADLOCKS. Each row used to carry its own lock glyph,
 * which turned the nav into a wall of identical warnings and said less than a
 * single clear sentence does. This is the same mark and the same message as the
 * composer's lock (see BlotLockMark), so the two read as one gate.
 *
 * ⚠️ IT LIFTS THE MOMENT THE RAIL UNLOCKS, WHICH IS STEP THREE AND NOT THE END OF
 * THE TUTORIAL. From there the walkthrough is asking the owner to open panels
 * from this nav — Brand, then Creatives, then Products — so an overlay covering
 * it for the whole tour would make every remaining step impossible. Rows that are
 * still gated stay dimmed and unclickable underneath.
 *
 * ⚠️ IT DOES NOT BLOCK THE ACCOUNT ROW AT THE FOOT OF THE RAIL. Sign out and the
 * route to billing live there, and the tutorial must never be able to cover
 * either — every trial ends. That row carries `relative z-20` in AppRail and so
 * sits above this, which is structural: a `bottom-16` here would drift the first
 * time the row changed height. Same reasoning as ALWAYS_OPEN in tutorialSteps.
 */
export default function TutorialRailLock() {
  const { active, settling, isUnlocked } = useTutorial();
  /**
   * ⚠️ SETTLING SHOWS IT TOO, BECAUSE THE RAIL IS ALREADY SHUT BY THEN. AppRail
   * treats settling as locked so the nav does not paint open and then collapse;
   * without the same condition here the owner would get a dimmed, unclickable
   * rail with nothing on it saying why. The two must move together.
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
          {/* ⚠️ CENTERED AND CLIPPED TO THE COLLAPSED WIDTH. The rail is 56px
              until it expands, and it does not expand while this is up, so the
              copy has to survive at that width. Two short lines, centred, rather
              than one that truncates to nothing. */}
          <p className="text-center text-[10px] font-medium leading-tight text-slate">
            Locked
          </p>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
