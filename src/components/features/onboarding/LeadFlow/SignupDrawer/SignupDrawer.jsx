"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import SignupChoice from "./SignupChoice";
import SignupSent from "./SignupSent";

/**
 * Creating the account, inside the conversation rather than on top of it.
 *
 * ⚠️ Rises in the chat column, not over the screen. A dialog over the whole
 * workspace would dim the report and steal focus from both columns to ask one
 * question, reading as an interruption rather than the next thing in the flow.
 * The account form arrives in the same place the last three answers did, and
 * the report they're signing up for stays lit and untouched beside it.
 *
 * ⚠️ Full screen on mobile, contained on desktop, one component: below `lg` the
 * two columns are stacked, so there's no "chat side" to rise inside and `fixed
 * inset-0` owns the viewport. From `lg` up, `lg:absolute` binds it to the chat
 * column's own box (which is why that column is `relative`), so the report
 * keeps its two thirds.
 *
 * ⚠️ No backdrop, deliberately: a scrim says "the thing behind this is not what
 * you want right now", but the analysis is the reason they're signing up, so
 * dimming it would argue against the form.
 *
 * ⚠️ The X stays: this visitor is mid-way through reading their own analysis,
 * so closing returns them to it rather than abandoning anything. Escape does
 * the same.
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

          {/* ⚠️ `m-auto` centers it, not `justify-center`: this is a scroll
              container, and `justify-center` on an overflowing flex column
              pushes the excess out both ends, so the top of the form would go
              above the scrollport and never scroll back into view. Auto margins
              collapse to zero once content stops fitting, so it centers when
              there's room and scrolls normally from the top when there isn't. */}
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
