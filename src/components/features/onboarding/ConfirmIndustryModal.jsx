"use client";

import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui";
import IndustryDropdown from "@/components/features/brand/BusinessContextSection/IndustryDropdown";

/**
 * The one question that has to be right before anything runs.
 *
 * ⚠️ Blot declares Meta's special ad category (credit, employment, housing,
 * politics) from this label. A wrong answer is a policy violation on a real ad
 * account, so the classifier's guess must never ride into a campaign unconfirmed.
 *
 * Every door out of onboarding comes through this one gate in front of one
 * handler.
 *
 * IndustryDropdown's `needsConfirmation` holds the button until the reader ticks
 * the box or picks an answer themselves. A manual pick counts as confirmation.
 */
export default function ConfirmIndustryModal({ open, initialIndustry, onConfirm, onClose, busy }) {
  const [industry, setIndustry] = useState(initialIndustry || "");
  // A value Blot guessed arrives unconfirmed. An empty one has nothing to
  // confirm yet, and picking will set this to true on its own.
  const [confirmed, setConfirmed] = useState(false);

  /**
   * ⚠️ The guess is read when the modal opens, not when it mounts. LeadFlow
   * renders this unconditionally, so it mounts during the analysis while
   * `lead.brand` is still null, and a useState initializer would capture "".
   *
   * Only on the open transition. SWR hands back a fresh lead on each
   * revalidation, and syncing on every `initialIndustry` change would overwrite
   * a pick the reader just made.
   *
   * `confirmed` resets on every open, so a changed guess cannot inherit an old
   * tick.
   */
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open && !wasOpen.current) {
      setIndustry(initialIndustry || "");
      setConfirmed(false);
    }
    wasOpen.current = open;
  }, [open, initialIndustry]);

  const canContinue = Boolean(industry) && confirmed && !busy;

  return (
    <Modal isOpen={open} onClose={onClose} title="One thing before you go" darkBackdrop>
      <div className="space-y-4">
        <p className="text-sm leading-relaxed text-slate">
          Meta treats some industries differently. Credit, employment, housing and politics have
          their own targeting rules, and Blot has to declare which one you are before it can run
          anything. Check this is right.
        </p>

        <IndustryDropdown
          value={industry}
          onChange={setIndustry}
          needsConfirmation
          confirmed={confirmed}
          onConfirmedChange={setConfirmed}
          // ⚠️ Without this the confirmation and the compliance disclaimer float
          // to `left-full` — outside the dialog — and render over the page
          // behind it. See the prop's own note in IndustryDropdown.
          stackedConfirmation
        />

        <button
          type="button"
          onClick={() => onConfirm(industry)}
          disabled={!canContinue}
          className="w-full rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "One moment..." : "That's right, continue"}
        </button>
      </div>
    </Modal>
  );
}
