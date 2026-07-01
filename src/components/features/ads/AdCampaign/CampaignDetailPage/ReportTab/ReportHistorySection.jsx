"use client";

import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import ReportActionItem from "./ReportActionItem";
import ReportLedgerItem from "./ReportLedgerItem";
import { resolvedAtOf } from "./reportMoveParts";

function Card({ children }) {
  return <div className="rounded-xl border border-slate/12 bg-slate/[0.02] px-3.5 py-3">{children}</div>;
}

const recencyOf = (row) => new Date(resolvedAtOf(row) || row.created_at || 0).getTime();

/**
 * A collapsed history section of resolved cards, closed by default so it never competes with the
 * live worklist. Used for both "Completed" (moves the owner did or Blot cleared, ledger answers /
 * finished tasks) and "Dismissed" (cards the owner passed on). Moves and ledger items are merged
 * into ONE list ordered most-recently-acted-on first — no sort control, always recency. Each card
 * renders its own resolved state (green/neutral check or red ✕), read-only + an Ask Blot follow-up.
 */
export default function ReportHistorySection({ title, moves = [], ledgerItems = [], campaignId }) {
  const [open, setOpen] = useState(false);
  const count = moves.length + ledgerItems.length;
  if (!count) return null;

  const rows = [
    ...moves.map((m) => ({ _type: "move", data: m })),
    ...ledgerItems.map((l) => ({ _type: "ledger", data: l })),
  ].sort((a, b) => recencyOf(b.data) - recencyOf(a.data));

  return (
    <div className="mt-6 border-t border-slate/10 pt-4">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate transition-colors hover:text-ink"
      >
        <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
        {title}
        <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-slate/10 px-1.5 text-[11px] font-semibold tabular-nums text-slate">
          {count}
        </span>
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          {rows.map(({ _type, data }) => (
            <Card key={data.id}>
              {_type === "move" ? (
                <ReportActionItem action={data} campaignId={campaignId} />
              ) : (
                <ReportLedgerItem item={data} campaignId={campaignId} />
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
