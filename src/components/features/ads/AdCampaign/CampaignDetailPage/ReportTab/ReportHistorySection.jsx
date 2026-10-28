"use client";

import { useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import ReportActionItem from "./ReportActionItem";
import ReportLedgerItem from "./ReportLedgerItem";
import { resolvedAtOf } from "./reportMoveParts";

function Card({ children }) {
  return <div className="rounded-xl border border-slate/12 bg-card/60 px-3.5 py-3">{children}</div>;
}

const recencyOf = (row) => new Date(resolvedAtOf(row) || row.created_at || 0).getTime();

/**
 * A collapsed history section of resolved cards, closed by default so it never competes with the
 * live worklist. Used for both "Completed" (moves the owner did or Blot cleared, ledger answers /
 * finished tasks) and "Dismissed" (cards the owner passed on). Moves and ledger items are merged
 * into ONE list ordered most-recently-acted-on first — no sort control, always recency. Each card
 * renders its own resolved state (green/neutral check or red ✕), read-only + an Ask Blot follow-up.
 *
 * `fixed` shows it always open under a plain heading, with no fold: Completed in the drawer,
 * which has its own nav to jump past it. `section` names the block that nav scrolls to.
 */
export default function ReportHistorySection({ title, section, moves = [], ledgerItems = [], campaignId, fixed = false }) {
  const [folded, setFolded] = useState(true);
  const open = fixed || !folded;
  const count = moves.length + ledgerItems.length;
  if (!count) return null;

  const rows = [
    ...moves.map((m) => ({ _type: "move", data: m })),
    ...ledgerItems.map((l) => ({ _type: "ledger", data: l })),
  ].sort((a, b) => recencyOf(b.data) - recencyOf(a.data));

  return (
    <div data-section={section} className="mt-6 border-t border-slate/10 pt-4">
      {fixed ? (
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-slate">{title}</h3>
      ) : (
        <button
          type="button"
          onClick={() => setFolded((f) => !f)}
          aria-expanded={open}
          className="flex w-full items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate transition-colors hover:text-ink"
        >
          <ChevronDownIcon className={`w-3.5 h-3.5 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
          {title}
          <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-slate/10 px-1.5 text-[11px] font-semibold tabular-nums text-slate">
            {count}
          </span>
        </button>
      )}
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
