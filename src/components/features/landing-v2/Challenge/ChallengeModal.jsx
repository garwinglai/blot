"use client";

import { Modal } from "@/components/ui";
import { CHALLENGE } from "@/content/landing-v2";
import { fillAmounts } from "./challengeAmounts";
import ChallengeDetails from "./ChallengeDetails";

const { modal, widget } = CHALLENGE;

// The full terms, sized to ONE screen — see ChallengeDetails for what came out.
//
// The title carries the term length, filled from the billing config like every
// other number in the offer. A "3" typed here would have outlived the term.
//
// The footer follows whoever is reading: sign up on the landing page, go to the
// plans in the app, and no footer at all when neither action is available.
export default function ChallengeModal({ isOpen, onClose, onOpenSignup, onOpenPlans }) {
  const action = onOpenPlans || onOpenSignup;
  const actionLabel = onOpenPlans ? widget.plansCta : modal.cta;

  const startChallenge = () => {
    onClose();
    action?.();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={fillAmounts(modal.title, modal.interval)}
      showCloseButton
      maxWidth="max-w-lg"
      // A MAX, not a height: the terms fit on one screen now, so the box is as
      // tall as they are and only a small phone ever scrolls. 90, not 85 —
      // the last of the small print landed just under the old ceiling on a
      // phone, which is the one place scrolling costs the most.
      heightClass="max-h-[90vh]"
      // On the title row rather than in the body: it qualifies the whole offer,
      // not the paragraph it used to sit above.
      titleAccessory={
        // Desktop only, and nowrap where it does show. Beside the title on a
        // phone it either stacked to three lines itself or squeezed the title
        // into three, and both push the last line of the small print below the
        // fold. Every surface that opens this modal already says "limited time"
        // on the control the reader just pressed, so the claim isn't lost.
        <span className="hidden whitespace-nowrap rounded-full bg-apricot/10 px-2.5 py-1 text-[11px] font-semibold text-apricot-deep sm:inline-flex">
          {widget.limitedPill}
        </span>
      }
      // No footer where the reader has nowhere new to go — the button would only
      // ever say "you are already here".
      footer={
        action ? (
          <button
            type="button"
            onClick={startChallenge}
            className="w-full rounded-lg bg-coal px-6 py-3 text-base font-medium text-cream transition-opacity duration-200 hover:opacity-90"
          >
            {actionLabel}
          </button>
        ) : null
      }
    >
      <ChallengeDetails />
    </Modal>
  );
}
