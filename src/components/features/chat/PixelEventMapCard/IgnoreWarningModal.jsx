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
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 p-4">
        <div className="w-full max-w-md rounded-lg bg-paper p-5 shadow-lg">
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
              className="rounded-md bg-ink px-3 py-1.5 text-[13px] font-medium text-cream transition-colors hover:bg-ink/90 disabled:opacity-50"
            >
              {busy ? "Skipping" : "Skip mapping"}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
