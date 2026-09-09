"use client";

import { motion } from "motion/react";
import { TUTORIAL_OUTRO } from "@/lib/tutorial/tutorialScript";

/**
 * What Blot says once the gate comes off.
 *
 * ⚠️ THE CELEBRATION IS NOT IN HERE, AND THAT SEPARATION IS A BUG FIX. The
 * confetti used to hang off this component, so it could only play while these
 * words were on screen — and this component waits for the transcript to stop
 * typing. Anything that delayed or briefly unmounted the outro took the
 * celebration with it. The confetti belongs to the unlock, not to the copy, so
 * it now lives in TutorialTranscript where nothing gates it.
 */
export default function TutorialOutro() {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: [0.25, 0.1, 0.25, 1] }}
      className="relative py-2"
    >
      <p className="mb-2.5 text-[15px] font-medium leading-relaxed text-ink">
        {TUTORIAL_OUTRO.lines[0]}
      </p>
      {TUTORIAL_OUTRO.lines.slice(1).map((line) => (
        <p key={line} className="mb-2.5 text-[15px] leading-relaxed text-ink">
          {line}
        </p>
      ))}
    </motion.div>
  );
}
