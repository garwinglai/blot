"use client";

import { Button } from "@/components/ui/Button";

/**
 * EditLedgerCard — the running list of manual plan edits, shown in the chat above
 * the composer. It accumulates edits (does NOT re-analyze) until the user hits
 * Re-review (runs one Blot re-analysis over all of them) or Deny. On either the
 * ledger clears to a brief confirmation. See BLOT-EDIT-LEDGER.md.
 */
export default function EditLedgerCard({ ledger, onReReview, onDeny, busy = false }) {
  if (!ledger) return null;

  if (ledger.status === "reanalyzed" || ledger.status === "denied") {
    return (
      <div className="mb-3 rounded-lg border border-slate/15 bg-paper px-3 py-2 text-[12px] text-slate">
        {ledger.status === "reanalyzed" ? "Edits reanalyzed" : "Edits reanalysis denied"}
      </div>
    );
  }

  const entries = ledger.entries || [];
  if (entries.length === 0) return null;

  return (
    <div className="mb-3 rounded-lg border border-slate/15 border-l-2 border-l-plum/40 bg-paper px-3 py-2.5">
      <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-plum/70 mb-1">
        Edits by user ({entries.length})
      </p>
      <p className="text-[11.5px] text-slate/80 mb-2 leading-snug">
        Ask Blot to review these edits and make sure the plan is still set up the best way.
      </p>
      <ul className="space-y-1">
        {entries.map((e) => (
          <li key={e.field} className="text-[12px] text-ink/75">
            <span className="font-medium text-ink/90">{e.label}:</span> {e.from} → {e.to}
          </li>
        ))}
      </ul>
      <div className="mt-2.5 flex items-center justify-end gap-2">
        <Button
          variant="secondary"
          size="sm"
          className="!px-3 !py-1 !text-[11px] !rounded-md"
          onClick={onReReview}
          loading={busy}
          disabled={busy}
        >
          Re-review plan
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="!px-3 !py-1 !text-[11px] !rounded-md"
          onClick={onDeny}
          disabled={busy}
        >
          Don&apos;t review
        </Button>
      </div>
    </div>
  );
}
