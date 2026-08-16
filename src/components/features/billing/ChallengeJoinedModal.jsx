"use client";

import { Modal } from "@/components/ui";
import { CHALLENGE } from "@/content/landing-v2";
import { fillAmounts } from "@/components/features/landing-v2/Challenge/challengeAmounts";

/**
 * Shown once, right after a bi-annual subscription goes through while the offer
 * was open. Confirms they're in and points at where the tracker lives, because
 * the dock button is the only place the challenge exists from here on.
 *
 * Never shown for monthly: those plans aren't in the challenge, and congratulating
 * someone on entering something they haven't is worse than saying nothing.
 */
export default function ChallengeJoinedModal({ isOpen, onClose }) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="You're in the challenge"
      showCloseButton
      maxWidth="max-w-sm"
    >
      {/* The joined variant, not `promise` — that one opens by telling the
          reader to subscribe, which is the thing they just did. Filled, because
          the term length is read from the billing config rather than typed. */}
      <p className="text-sm leading-relaxed text-ink">
        {fillAmounts(CHALLENGE.modal.promiseJoined, CHALLENGE.modal.interval)}
      </p>

      {/* Doesn't promise a countdown: at this exact moment there isn't one, and
          won't be until they launch. The tracker itself says so. */}
      <p className="mt-3 text-sm leading-relaxed text-slate">
        Track it any time from the meter in the bottom left corner. It shows which rules
        you&apos;ve met and how long you have left once your first campaign is live.
      </p>

      <button
        type="button"
        onClick={onClose}
        className="mt-5 w-full rounded-lg bg-coal px-4 py-2.5 text-sm font-medium text-cream transition-opacity duration-200 hover:opacity-90"
      >
        Got it
      </button>
    </Modal>
  );
}
