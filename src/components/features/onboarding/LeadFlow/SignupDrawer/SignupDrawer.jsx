"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import SignupChoice from "./SignupChoice";
import SignupSent from "./SignupSent";

/**
 * Creating the account, inside the conversation rather than on top of it.
 *
 * ⚠️ IT RISES IN THE CHAT COLUMN, NOT OVER THE SCREEN. This replaced a centered
 * modal. A dialog over the whole workspace dims the report and steals focus from
 * both columns to ask one question, which reads as an interruption of the flow
 * rather than the next thing in it. The chat column is where the visitor has
 * been answering all along, so the account form arrives in the same place their
 * last three answers did, and the report they are signing up FOR stays lit and
 * untouched beside it.
 *
 * ⚠️ FULL SCREEN ON MOBILE, CONTAINED ON DESKTOP, AND THAT IS ONE COMPONENT.
 * Below `lg` the two columns are stacked, so there is no "chat side" to rise
 * inside — `fixed inset-0` owns the viewport. From `lg` up, `lg:absolute` binds
 * it to the chat column's own box (which is why that column is `relative`), so
 * the report keeps its two thirds.
 *
 * ⚠️ NO BACKDROP, DELIBERATELY. A scrim exists to say "the thing behind this is
 * not what you want right now". Here it is: the analysis is the reason they are
 * signing up. Dimming it would argue against the form.
 *
 * ⚠️ THE X STAYS. Same reasoning the modal carried: this visitor is mid-way
 * through reading their own analysis, so closing returns them to it rather than
 * abandoning anything. Escape does the same.
 */
/**
 * @param {object} props
 * @param {{ email: string }|null} [props.existingAccount] a refused Google
 *   sign-up, passed straight through to the choice screen.
 * @param {(email?: string) => void} props.onLogin raises the log-in modal.
 */
export default function SignupDrawer({
  open,
  onClose,
  email,
  hasAnalysis,
  next,
  existingAccount,
  onLogin,
}) {
  // Which address the confirmation went to. Null until the email path succeeds,
  // and reset on every open so a re-opened drawer never shows a stale receipt.
  const [sentTo, setSentTo] = useState(null);
  const reduceMotion = useReducedMotion();

  useEffect(() => {
    if (!open) return;
    setSentTo(null);
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // Under reduced motion the drawer still ARRIVES — it just does not travel.
  // Losing the transition entirely would make it appear with no evidence that
  // anything happened, which is the failure the motion policy is written against.
  const slide = reduceMotion
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } }
    : { initial: { y: "100%" }, animate: { y: 0 }, exit: { y: "100%" } };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          {...slide}
          transition={{ duration: 0.38, ease: [0.25, 0.1, 0.25, 1] }}
          role="dialog"
          aria-modal="true"
          aria-label="Finish signing up"
          className="fixed inset-0 z-[100] flex flex-col bg-paper lg:absolute lg:z-40 lg:border-l lg:border-silver/25"
        >
          <div className="flex shrink-0 justify-end px-4 pt-4">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back to the report"
              className="rounded p-1 text-slate transition-colors hover:bg-coal/10"
            >
              <XMarkIcon className="h-5 w-5" />
            </button>
          </div>

          {/* ⚠️ `m-auto` CENTERS IT, NOT `justify-center`, AND THE DIFFERENCE
              ONLY SHOWS UP ON A SHORT SCREEN. This is a scroll container, and
              `justify-center` on an overflowing flex column pushes the excess
              out BOTH ends — the top of the form goes above the scrollport and
              cannot be scrolled back to. Auto margins collapse to zero once the
              content stops fitting, so the form is centered when there is room
              and scrolls normally from the top when there is not, which is every
              phone with the keyboard up. */}
          <div className="flex min-h-0 flex-1 overflow-y-auto px-6 pb-10">
            <div className="m-auto w-full max-w-sm">
              {sentTo ? (
                <SignupSent email={sentTo} />
              ) : (
                <SignupChoice
                  email={email}
                  hasAnalysis={hasAnalysis}
                  next={next}
                  onSent={setSentTo}
                  existingAccount={existingAccount}
                  onLogin={onLogin}
                />
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
