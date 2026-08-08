"use client";

import { Modal } from "@/components/ui";
import { CHALLENGE } from "@/content/landing-v2";
import ChallengeDetails from "./ChallengeDetails";

const { modal, widget } = CHALLENGE;

// The full terms. One term only — the bi-annual plan — so there is nothing to
// switch between and no tab control.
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
      title={modal.title}
      showCloseButton
      maxWidth="max-w-lg"
      heightClass="max-h-[85vh]"
      // On the title row rather than in the body: it qualifies the whole offer,
      // not the paragraph it used to sit above.
      titleAccessory={
        <span className="rounded-full bg-apricot/10 px-2.5 py-1 text-[11px] font-semibold text-apricot-deep">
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
