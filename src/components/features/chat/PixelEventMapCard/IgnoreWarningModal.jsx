"use client";

import { ModalPortal } from "@/components/ui";

/**
 * What skipping actually costs, in the owner's own numbers.
 *
 * Name the consequence concretely. A vague "this may affect accuracy" warning
 * gets clicked past.
 */
export default function IgnoreWarningModal({ open, onConfirm, onCancel, busy }) {
  if (!open) return null;
  return (
    <ModalPortal>
      {/*
        ⚠️ The scrim is `black`, not `ink`. `ink` flips to near-white in dark
        mode, so it would lighten the page instead of dimming it.
        The card is `bg-raised`, not `bg-paper`, because paper is the chat
        panel's own tone and the dialog would have no edge.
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
              // ⚠️ `text-paper`, never `text-cream`, on a solid `bg-ink`. `ink`
              // flips with the theme and `cream` does not, so cream text is
              // unreadable on the dark-mode fill. `paper` flips with ink.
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
