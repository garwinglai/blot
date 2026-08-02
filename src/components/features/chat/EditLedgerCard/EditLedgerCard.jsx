"use client";

import { useState } from "react";
import { ArrowUturnLeftIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";

/**
 * EditLedgerCard — the running list of manual plan edits, shown in the chat above
 * the composer. It accumulates edits (does NOT re-analyze) until the user hits
 * Re-review (runs one Blot re-analysis over all of them) or Deny. On either the
 * ledger clears to a brief confirmation. See BLOT-EDIT-LEDGER.md.
 */
export default function EditLedgerCard({ ledger, onReReview, onDeny, onUndo, busy = false }) {
  // Local pending state gives instant click feedback. The parent's `busy` flag
  // only flips once the LLM stream starts, which is a beat after the click (a
  // credits check has to round-trip first) — long enough to feel like a dead
  // button. Setting this synchronously on click closes that gap.
  const [pending, setPending] = useState(null);
  // Which row's Undo is mid-flight, so that row shows a spinner instantly.
  const [undoing, setUndoing] = useState(null);

  const isBusy = busy || pending !== null || undoing !== null;

  const handleReReview = async () => {
    if (isBusy) return;
    setPending("review");
    try {
      await onReReview?.();
    } finally {
      // If the ledger cleared, the card has already swapped to the confirmation
      // view and this is a no-op. If it didn't (e.g. out of credits), this
      // re-enables the buttons so the user can try again.
      setPending(null);
    }
  };

  const handleDeny = async () => {
    if (isBusy) return;
    setPending("deny");
    try {
      await onDeny?.();
    } finally {
      setPending(null);
    }
  };

  const handleUndo = async (entry) => {
    if (isBusy) return;
    setUndoing(entry.field);
    try {
      await onUndo?.(entry);
    } finally {
      // The reverted row usually vanishes (the ledger re-renders without it), so
      // this is a no-op then; it only matters if the revert failed and the row
      // stayed, where it re-enables Undo.
      setUndoing(null);
    }
  };

  if (!ledger) return null;

  if (ledger.status === "reanalyzed" || ledger.status === "denied") {
    return (
      <div className="mb-3 rounded-lg border border-slate/15 bg-paper px-3 py-2 text-[12px] text-slate">
        {ledger.status === "reanalyzed" ? "Reviewed your edits." : "Skipped the review."}
      </div>
    );
  }

  const entries = ledger.entries || [];
  if (entries.length === 0) return null;

  // Blot is mid-analysis on an EARLIER batch and this is a fresh ledger that
  // appeared from a new edit. The buttons stay disabled — the user can only
  // re-review once the running analysis finishes — and we say why instead of
  // showing a spinner that reads as "you already clicked this."
  const waitingOnPrevious = busy && pending === null && undoing === null;
  // Undo needs the baseline snapshot to restore from; older in-flight ledgers
  // predate it, so only offer Undo when both the handler and baseline exist.
  const canUndo = !!onUndo && !!ledger.baseline;

  return (
    <div className="mb-3 rounded-lg border border-slate/15 border-l-2 border-l-plum/40 bg-paper px-3 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-plum/70 mb-1">
        Your edits ({entries.length})
      </p>
      <p className="text-[11.5px] text-slate/80 mb-2 leading-snug">
        {waitingOnPrevious
          ? "Blot is reviewing your last edits. You can review these once it's done."
          : "Want me to review these and make sure the plan is still set up the best way?"}
      </p>
      <ul className="space-y-1">
        {entries.map((e) => (
          <li key={e.field} className="flex items-start gap-2 text-[12px] text-ink/75">
            <span className="min-w-0 flex-1">
              <span className="font-medium text-ink/90">{e.label}:</span> {e.from} → {e.to}
            </span>
            {canUndo && (
              <button
                type="button"
                onClick={() => handleUndo(e)}
                disabled={isBusy}
                className="shrink-0 inline-flex items-center gap-1 text-[11px] text-slate/70 hover:text-plum disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                aria-label={`Undo ${e.label}`}
              >
                {undoing === e.field ? (
                  <span className="w-3 h-3 rounded-full border-2 border-current border-t-transparent animate-spin" />
                ) : (
                  <ArrowUturnLeftIcon className="w-3.5 h-3.5" />
                )}
                Undo
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-2.5 flex items-center justify-end gap-2">
        <Button
          variant="secondary"
          size="sm"
          className="!px-3 !py-1 !text-[11px] !rounded-md"
          onClick={handleReReview}
          loading={pending === "review"}
          disabled={isBusy}
        >
          Re-review plan
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="!px-3 !py-1 !text-[11px] !rounded-md"
          onClick={handleDeny}
          loading={pending === "deny"}
          disabled={isBusy}
        >
          Don&apos;t review
        </Button>
      </div>
    </div>
  );
}
