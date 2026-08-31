"use client";

import { Modal } from "@/components/ui";
import SignupForm from "@/components/features/signup/SignupPage/SignupForm";

/**
 * Creating the account, over the analysis rather than instead of it.
 *
 * ⚠️ THE REPORT STAYS ON SCREEN, AND THAT IS THE POINT. Signing up is being
 * asked for in exchange for the findings, so the findings should still be
 * visible while it is asked. The previous version swapped both columns for a
 * signup page — no navigation, but visually indistinguishable from leaving —
 * which put the reason for signing up behind the form asking them to.
 *
 * ⚠️ IT IS THE REAL SignupForm, IN ITS MODAL VARIANT, NOT A COPY. Two signup
 * forms means two places to wire auth, two places to fix a bug, and two subtly
 * different promises above the same button. The variant drops the full-height
 * centering, the paper ground, the seam and the home link — all of which belong
 * to a column that owns a screen and fight a dialog's own chrome.
 *
 * ⚠️ A MODAL HAS AN X, AND HERE THAT IS CORRECT. /signup is a route precisely
 * because an overlay offers a one-tap way out of a decision (see SignupPage).
 * The reasoning inverts on this screen: this visitor is not being asked to
 * commit cold, they are mid-way through reading their own analysis, and closing
 * this returns them to it rather than abandoning anything. The route still
 * exists for everyone arriving without a lead.
 */
export default function LeadSignupModal({ open, onClose, email, hasAnalysis }) {
  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title="Finish signing up"
      maxWidth="max-w-md"
      darkBackdrop
    >
      <SignupForm variant="modal" initialEmail={email} hasAnalysis={hasAnalysis} />
    </Modal>
  );
}
