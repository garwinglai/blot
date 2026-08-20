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
 * Top-centre, where the eye already is after clicking something in a panel, and
 * clear of both the left nav and the right-hand chat composer. It drops in from
 * above so the motion reads as arriving rather than rising off the page.
 *
 * Plum rather than ink: this confirms an action the owner just took, so it should
 * read as the product speaking, not as a system log line. `text-white` (not
 * text-paper) because contrast on a filled toast must not flip in dark mode.
 *
 * ⚠️ THREE TONES BECAUSE THERE ARE THREE OUTCOMES, and rendering them alike is
 * how "your ad is live" gets said about an ad Meta disapproved. `default` is
 * the clean win. `warn` is "it worked, and here is what is still stopping it" —
 * the switch moved but nothing delivers yet. `error` is "nothing changed".
 *
 * role="status" + aria-live="polite" so a screen reader announces it without
 * stealing focus mid-task. A warning or a failure holds longer than a
 * confirmation: it carries something to read, not just something to notice.
 *
 * @param {"default"|"warn"|"error"} tone
 */
const TONE_FILL = {
  default: "bg-plum",
  warn: "bg-amber-600",
  error: "bg-red-600",
};

export default function Toast({ message, isOpen, onDismiss, tone = "default", duration }) {
  const hold = duration ?? (tone === "default" ? 2600 : 5000);
  useEffect(() => {
    if (!isOpen || !onDismiss) return;
    const timer = setTimeout(onDismiss, hold);
    return () => clearTimeout(timer);
  }, [isOpen, onDismiss, hold, message]);

  return (
    <AnimatePresence>
      {isOpen && message && (
        <motion.div
          role="status"
          aria-live="polite"
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.16, ease: "easeOut" }}
          className="fixed top-6 left-1/2 -translate-x-1/2 z-[60] pointer-events-none"
        >
          <div
            className={`max-w-[min(90vw,30rem)] px-4 py-2.5 rounded-lg text-white text-[13px] font-semibold shadow-lg text-center text-balance ${
              TONE_FILL[tone] || TONE_FILL.default
            }`}
          >
            {message}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
