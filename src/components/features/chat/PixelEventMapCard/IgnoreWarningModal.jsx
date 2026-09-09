"use client";

import { ModalPortal } from "@/components/ui";

/**
 * What skipping actually costs, in the owner's own numbers.
 *
 * ⚠️ NOT "this may affect accuracy". A vague warning is one people click past,
 * which is precisely how the original soft pixel advisory failed: it ended with
 * "if you know it's connected, you're safe to launch", the owner did know, and
 * the campaign still ran at four times a normal CPM. Name the consequence
 * concretely enough that skipping is a real decision.
 */
export default function IgnoreWarningModal({ open, onConfirm, onCancel, busy }) {
  if (!open) return null;
  return (
    <ModalPortal>
      {/*
        ⚠️ THE SCRIM IS `black`, NOT `ink`. A scrim has one job: darken the
        ground so the box reads as floating. `ink` FLIPS — it is near-white
        (#eceaf0) in dark — so `bg-ink/40` LIGHTENED the page behind this
        dialog instead of dimming it. Same class of bug as the coal scrim
        Modal.jsx documents: pick a scrim by what it must do to the ground,
        not from the surface ramp.

        The card is `bg-raised`, the floating tier, NOT `bg-paper` — paper is
        the base tone the chat panel behind it already uses, so the dialog had
        no edge in either theme.
      */}
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
        <div className="w-full max-w-md rounded-lg border border-silver/50 bg-raised p-5 shadow-xl">
          <h3 className="text-[15px] font-semibold text-ink">Skip mapping?</h3>
          <p className="mt-2 text-[13px] leading-relaxed text-slate">
            Then I do not know what your pixel counts. I will use industry averages for your budget
            instead of your own numbers.
          </p>
          <p className="mt-2 text-[13px] leading-relaxed text-slate">
            Your ads may also chase something that never happens. That shows results here and nothing
            in your database.
          </p>
          <p className="mt-2 text-[13px] leading-relaxed text-slate">
            You can come back to this card any time.
          </p>
          <div className="mt-4 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="rounded-md px-3 py-1.5 text-[13px] text-slate transition-colors hover:text-ink disabled:opacity-50"
            >
              Go back
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={busy}
              // ⚠️ `text-paper`, NEVER `text-cream`, on a solid `bg-ink`.
              // `ink` flips with the theme and `cream` is a FIXED anchor, so in
              // dark this was #faf8f5 text on an #eceaf0 fill — 1.06:1, a button
              // you could see but not read. `paper` flips with ink, so the pair
              // stays inverted: near-black on light, near-white on dark
              // (13.6:1 and 15.3:1). Every other solid button in the app is
              // bg-ink/text-paper; this was the one that wasn't.
              className="rounded-md bg-ink px-3 py-1.5 text-[13px] font-medium text-paper transition-colors hover:bg-ink/90 disabled:opacity-50"
            >
              {busy ? "Skipping" : "Skip mapping"}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
