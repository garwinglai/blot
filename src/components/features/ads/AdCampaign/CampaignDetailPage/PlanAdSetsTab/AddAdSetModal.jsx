"use client";

import { Modal } from "@/components/ui/Modal";

/**
 * The fork shown before an ad set is added. Blot planned the ad set count, so
 * adding one is a strategy decision, not a blank append — either Blot reworks
 * the plan to fit it, or the user adds it manually with Blot advising alongside.
 * Neither path is silent: both hand off to a chat turn (see PlanAdSetsTab).
 */
export default function AddAdSetModal({ isOpen, onClose, onRecompute, onManual }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Add an ad set" maxWidth="max-w-md" showCloseButton>
      <p className="text-[13px] text-slate leading-relaxed mb-5">
        Blot sized this campaign, so adding an ad set changes the math. Pick how you want to add it — either way, Blot weighs in.
      </p>
      <div className="space-y-3">
        <Choice
          title="See what Blot recommends"
          body="Blot reviews the plan and tells you whether to add one, what it should test, and what to change first. You make the edits."
          onClick={onRecompute}
          primary
        />
        <Choice
          title="Add it myself"
          body="Add the ad set now and configure it. Blot reviews it and flags anything worth knowing before you launch."
          onClick={onManual}
        />
      </div>
    </Modal>
  );
}

function Choice({ title, body, onClick, primary = false }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left rounded-xl border p-4 transition-colors ${
        primary
          ? "border-plum/40 bg-plum/5 hover:bg-plum/10"
          : "border-silver/40 hover:bg-coal/5"
      }`}
    >
      <div className="text-[14px] font-medium text-ink">{title}</div>
      <div className="mt-1 text-[12.5px] text-slate leading-relaxed">{body}</div>
    </button>
  );
}
