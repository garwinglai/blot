"use client";

import { useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";

/**
 * A short confirmation that something happened, then it leaves.
 *
 * Deliberately not a modal. The alternative considered for "saved to assets" was
 * a dialog with a "don't show this again" checkbox, which is two pieces of UI to
 * deliver one fact and asks the owner to manage a preference about a message. A
 * notice that dismisses itself needs no preference at all, so there is nothing to
 * remember and nothing to turn off.
 *
 * Bottom-centre so it never sits under the right-hand chat panel or the left nav.
 * role="status" + aria-live="polite" so a screen reader announces it without
 * stealing focus mid-task.
 */
export default function Toast({ message, isOpen, onDismiss, duration = 2600 }) {
  useEffect(() => {
    if (!isOpen || !onDismiss) return;
    const timer = setTimeout(onDismiss, duration);
    return () => clearTimeout(timer);
  }, [isOpen, onDismiss, duration, message]);

  return (
    <AnimatePresence>
      {isOpen && message && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[60] pointer-events-none"
        >
          <div className="px-3.5 py-2 rounded-lg bg-ink text-paper text-[13px] font-medium shadow-lg whitespace-nowrap">
            {message}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
