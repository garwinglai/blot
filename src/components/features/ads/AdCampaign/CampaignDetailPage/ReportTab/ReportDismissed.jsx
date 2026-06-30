"use client";

import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import ReportActionItem from "./ReportActionItem";
import ReportLedgerItem from "./ReportLedgerItem";

function Card({ children }) {
  return <div className="rounded-xl border border-slate/12 bg-slate/[0.02] px-3.5 py-3">{children}</div>;
}

/**
 * Collapsed history of moves the owner passed on ("Not now"). Closed by default so it never
 * competes with the live recommended moves; expanding it lists each dismissed card with its red ✕
 * so the owner can keep track of what they declined. Read-only — no Next/dismiss controls, just the
 * record and an Ask Blot follow-up (handled inside ReportActionItem's dismissed state).
 */
export default function ReportDismissed({ items = [], ledgerItems = [], campaignId }) {
  const [open, setOpen] = useState(false);
  const count = items.length + ledgerItems.length;
  if (!count) return null;

  return (
    <div className="mt-6 border-t border-slate/10 pt-4">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate transition-colors hover:text-ink"
      >
        <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        Dismissed
        <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-slate/10 px-1.5 text-[11px] font-semibold tabular-nums text-slate">
          {count}
        </span>
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          {items.map((a) => (
            <Card key={a.id}>
              <ReportActionItem action={a} campaignId={campaignId} />
            </Card>
          ))}
          {ledgerItems.map((l) => (
            <Card key={l.id}>
              <ReportLedgerItem item={l} campaignId={campaignId} />
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
