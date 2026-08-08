"use client";

import { useState } from "react";
import { Modal } from "@/components/ui";
import { CHALLENGE } from "@/content/landing-v2";
import ChallengeTabs from "./ChallengeTabs";
import ChallengeDetails from "./ChallengeDetails";

const { modal } = CHALLENGE;

// The full terms. Two tabs, one per subscription term — the criteria are the
// same either way, so only the run window and the refunded amount change.
//
// The footer follows whoever is reading: sign up on the landing page, go to the
// plans in the app, and no footer at all when neither action is available.
export default function ChallengeModal({ isOpen, onClose, onOpenSignup, onOpenPlans }) {
  const [activeKey, setActiveKey] = useState(modal.tabs[0].key);
  const tab = modal.tabs.find((t) => t.key === activeKey) || modal.tabs[0];

  const action = onOpenPlans || onOpenSignup;
  const actionLabel = onOpenPlans ? CHALLENGE.widget.plansCta : modal.cta;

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
      {/* Above the tabs because it's true on either plan: whether you're eligible
          at all is settled before you pick a term. */}
      <p className="text-center text-xs leading-relaxed text-slate">{modal.joinNote}</p>

      {/* Term next: everything below it changes with the choice, so it can't sit
          under a paragraph of preamble. */}
      <div className="mt-4 flex justify-center">
        <ChallengeTabs activeKey={activeKey} onChange={setActiveKey} />
      </div>

      {/* Keyed on the term so the panel fades in on every switch. Same swap
          animation the pricing toggle uses, for the same reason. */}
      <div key={activeKey} className="mt-5 animate-price-swap">
        <ChallengeDetails tab={tab} />
      </div>
    </Modal>
  );
}
