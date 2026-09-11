"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { TUTORIAL_FINALE } from "@/lib/tutorial/tutorialScript";

/**
 * The one moment the walkthrough is allowed to congratulate itself.
 *
 * ⚠️ IT SHOWS ONCE AND LEAVES ON ITS OWN. A dismissible banner over a workspace
 * somebody has just been handed is one more thing to close; a card that appears,
 * says the thing, and goes is the same information with no chore attached. Three
 * seconds is long enough to read four words.
 *
 * ⚠️ IT DOES NOT BLOCK ANYTHING. No backdrop and `pointer-events-none`, because
 * the point of this instant is that the product is finally usable. An overlay
 * that swallows the first click after unlocking the chat would undo the thing it
 * is celebrating.
 *
 * ⚠️ IT IS NOT THE CONFETTI. That fires on the FIRST pick, when the gate comes
 * off and the chat opens. This fires when all three have been tried, which is a
 * different and later moment. Both exist because the owner earns two things.
 */
export default function TutorialCompleteOverlay({ show }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!show) return undefined;
    setVisible(true);
    const id = setTimeout(() => setVisible(false), 3200);
    return () => clearTimeout(id);
  }, [show]);

  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: -12, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.98 }}
          transition={{ duration: 0.35, ease: [0.25, 0.1, 0.25, 1] }}
          className="pointer-events-none fixed left-1/2 top-16 z-[100] flex -translate-x-1/2
            items-center gap-2.5 rounded-full border border-plum/30 bg-raised px-5 py-3 shadow-lg"
          role="status"
        >
          <CheckCircleIcon className="h-5 w-5 shrink-0 text-plum" aria-hidden="true" />
          <span className="text-[15px] font-medium text-ink">{TUTORIAL_FINALE.overlay}</span>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
