"use client";

import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui";
import IndustryDropdown from "@/components/features/brand/BusinessContextSection/IndustryDropdown";

/**
 * The one question that has to be right before anything runs.
 *
 * ⚠️ IT IS ASKED ONCE, AT THE LAST POSSIBLE MOMENT, AND IT IS NOT OPTIONAL.
 * Meta puts credit, employment, housing and political ads in special categories
 * with their own targeting rules, and Blot declares that category from this
 * label. Getting it wrong is not a worse recommendation, it is a policy
 * violation against a real ad account. Blot's classifier has already guessed
 * from the site, and a guess is exactly what must not be allowed to ride
 * silently into a live campaign.
 *
 * ⚠️ EVERY DOOR OUT OF ONBOARDING COMES THROUGH HERE — the finish card, the
 * panel's wall, and both Connect buttons — because they all end at the same
 * place. One gate in front of one handler, rather than a gate in front of
 * whichever entry points someone remembered to cover.
 *
 * ⚠️ AN AI-PREFILLED ANSWER IS NOT A CONFIRMED ONE. IndustryDropdown's
 * `needsConfirmation` mode holds the button until the reader either ticks the
 * box or picks a different answer themselves — a click IS the confirmation, so
 * choosing manually satisfies it without a second step. Handing them a filled
 * field and an enabled button trains them to click past the only question on
 * this page that can get their account banned.
 */
export default function ConfirmIndustryModal({ open, initialIndustry, onConfirm, onClose, busy }) {
  const [industry, setIndustry] = useState(initialIndustry || "");
  // A value Blot guessed arrives unconfirmed. An empty one has nothing to
  // confirm yet, and picking will set this to true on its own.
  const [confirmed, setConfirmed] = useState(false);

  /**
   * ⚠️ THE GUESS IS READ WHEN THE MODAL OPENS, NOT WHEN IT MOUNTS, AND THE
   * DIFFERENCE IS THE WHOLE BUG. This component is rendered unconditionally by
   * LeadFlow with only `open` toggling, so it mounts during the ANALYSIS, while
   * `lead.brand` is still null. `useState(initialIndustry)` therefore captured
   * "" and never looked again — and the reader was handed an empty "Select
   * industry..." on top of a classification Blot had already paid a model to
   * make. The field is only reachable after the read lands, so the answer is
   * always there by the time it is shown.
   *
   * ⚠️ ON THE TRANSITION, NOT ON EVERY PROP CHANGE. SWR hands back a fresh lead
   * on each revalidation, and syncing on `initialIndustry` alone would overwrite
   * a pick the reader had just made by hand with Blot's guess. Their answer has
   * to win over ours, which is the entire point of asking.
   *
   * ⚠️ `confirmed` RESETS TO FALSE EVERY TIME. A prefilled answer is not a
   * confirmed one, and carrying a tick over from a previous open would let a
   * changed guess through unread. See the note above about what this field
   * declares to Meta.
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
