"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowPathIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { useClickOutside } from "@/hooks";
import BlotMascot from "@/components/ui/Icons/BlotMascot";
import ReportActionItem from "./ReportActionItem";
import ReportLinkedMove from "./ReportLinkedMove";
import ReportLedgerItem from "./ReportLedgerItem";
import ReportPlatformItem from "./ReportPlatformItem";
import ReportAccountCapItem from "./ReportAccountCapItem";
import ReportHistorySection from "./ReportHistorySection";

const HEADER = "text-[11px] font-semibold uppercase tracking-[0.08em] text-slate";

function Card({ children }) {
  return <div className="rounded-xl border border-slate/12 bg-card px-3.5 py-3">{children}</div>;
}

/**
 * The ranked list: one card per move, stacked in one column, the same shape as Completed below.
 *
 * ⚠️ ONE COLUMN, NEVER A GRID. The board was once two cards to a line, which read as options to
 * weigh rather than a list to work down. It was then one frame of divided rows; the owner asked
 * for separate cards again (2026-10-28) once it moved into its own drawer, where it no longer
 * pushes the read down. The order is still the ranking.
 */

// The board is one ranked list: Blot rates every card's importance each analysis, so the owner
// always sees what to handle first. "Newest" falls back to when the card was raised. Priority is
// authoritative; created_at only breaks ties (and drives the Newest sort).
const rankOf = (x) => (Number.isFinite(x.priority_rank) ? x.priority_rank : Infinity);
const timeOf = (x) => new Date(x.created_at || 0).getTime();
const SORTERS = {
  important: (a, b) => rankOf(a) - rankOf(b) || timeOf(b) - timeOf(a),
  newest: (a, b) => timeOf(b) - timeOf(a),
};
const SORT_OPTIONS = [
  { key: "important", label: "Most important" },
  { key: "newest", label: "Newest" },
];

/**
 * Collapse linked moves into one board entry each.
 *
 * A group's slot in the ranking is its BEST member's rank, not an average or the lead's:
 * the decision is as urgent as the most urgent thing in it, and burying a group behind a
 * lone card because its second step ranked 7th would misstate what to do first.
 *
 * A group of one renders as a plain card. A member can be dismissed or cleared after creation,
 * and a linked card listing one step makes no sense on screen.
 */
export function groupMoves(executable) {
  const groups = new Map();
  const out = [];
  for (const a of executable) {
    const g = a.signal_data?.group_id;
    if (!g) { out.push({ _type: "move", data: a }); continue; }
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(a);
  }
  for (const [id, members] of groups) {
    if (members.length < 2) { out.push({ _type: "move", data: members[0] }); continue; }
    out.push({
      _type: "linked",
      id,
      members,
      // The sort reads `data`, so hand it the member that ranks best.
      data: members.reduce((best, m) => (rankOf(m) < rankOf(best) ? m : best), members[0]),
    });
  }
  return out;
}

// Compact sort control, sized to the section header (the nav Dropdown is 14px + left-anchored, too
// heavy for a row of section chrome). Right-anchored so its menu never overflows the edge.
function SortMenu({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useClickOutside(ref, () => setOpen(false), open);
  const current = SORT_OPTIONS.find((o) => o.key === value) || SORT_OPTIONS[0];
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1 text-[11px] font-medium text-slate transition-colors hover:text-ink"
      >
        Sort by:
        <span className="text-ink">{current.label}</span>
        <ChevronDownIcon className={`w-3 h-3 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-1.5 min-w-[132px] rounded-lg border border-slate/12 bg-paper py-1 shadow-lg">
          {SORT_OPTIONS.map((o) => (
            <button
              key={o.key}
              type="button"
              onClick={() => { onChange(o.key); setOpen(false); }}
              className={`block w-full px-3 py-1.5 text-left text-[12px] transition-colors hover:bg-slate/[0.04] ${o.key === value ? "font-medium text-ink" : "text-slate"}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * What to do next — every step the owner can take, as compact rows, in the moves drawer that
 * rides under every campaign tab (see MovesDrawer).
 * Operational blockers (account cap) and platform nudges (link product) pin above the rest;
 * below them the LIVE worklist — executable moves and advisory checks merged into ONE list,
 * ranked by the importance Blot assigned this run (sortable to Newest). Completed and Dismissed
 * drop into collapsed history. While the analysis streams the moves aren't ready, so a working
 * state shows.
 *
 * ⚠️ IT IS NO LONGER A 300px SIDEBAR, so the board pairs its cards once there is room. Stacked
 * full width, eight recommendations would push the read most of a screen down — which is the
 * cost that made the two-column layout worth dropping in the first place. Blockers stay full
 * width: they are one thing, and pairing them would read as two options.
 */
export default function ReportMoves({ streaming, refreshing = false, accountCap = null, platform = [], executable = [], ledger = [], dismissed = [], ledgerDismissed = [], completed = [], ledgerCompleted = [], analyzedAt = null, campaignId, onRefresh, onPlatformCta }) {
  const [sort, setSort] = useState("important");
  // Every fresh analysis (new computed_at) snaps the sort back to most-important, so a reanalyze
  // always returns to the full priority view even if the owner switched to Newest last run.
  // The drawer this sits in re-opens on the same signal.
  useEffect(() => { setSort("important"); }, [analyzedAt]);

  if (streaming) {
    return (
      <div>
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-slate/12 bg-slate/[0.02] px-4 py-12 text-center">
          <BlotMascot className="w-11 h-11" />
          <p className="text-[12px] text-slate">Blot is working out your moves…</p>
        </div>
      </div>
    );
  }

  // The ranked live board — executable moves + advisory checks as one sortable list.
  // Linked moves collapse into ONE entry first (see ReportLinkedMove): they are a single
  // decision, so they take a single slot and sort by their best-ranked member, rather than
  // appearing as two cards the owner could accept half of.
  const board = [
    ...groupMoves(executable),
    ...ledger.map((l) => ({ _type: "ledger", data: l })),
  ].sort((x, y) => SORTERS[sort](x.data, y.data));

  const total = (accountCap ? 1 : 0) + platform.length + board.length;
  const historyCount = dismissed.length + ledgerDismissed.length + completed.length + ledgerCompleted.length;
  // Nothing to show at all — no live moves and no history.
  if (total === 0 && historyCount === 0) return null;

  return (
    <div>
      {total > 0 && (
        <div data-section="recommended">
          <div className="mb-4 flex items-center justify-between gap-2">
            <h3 className={HEADER}>Recommended</h3>
            <div className="flex items-center gap-3">
              {refreshing && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate">
                  <ArrowPathIcon className="w-3 h-3 animate-spin" aria-hidden="true" />
                  Saving…
                </span>
              )}
              <SortMenu value={sort} onChange={setSort} />
            </div>
          </div>
          <div className="space-y-3">
            {accountCap && <ReportAccountCapItem finding={accountCap} campaignId={campaignId} />}
            {platform.map((p) => (
              <Card key={p.id}>
                <ReportPlatformItem finding={p} onAction={onPlatformCta} />
              </Card>
            ))}
            {board.map((entry, i) => (
              <Card key={entry._type === "linked" ? `g:${entry.id}` : entry.data.id}>
                {entry._type === "move" ? (
                  <ReportActionItem action={entry.data} campaignId={campaignId} onStatusChange={onRefresh} ordinal={i + 1} />
                ) : entry._type === "linked" ? (
                  <ReportLinkedMove actions={entry.members} campaignId={campaignId} onStatusChange={onRefresh} ordinal={i + 1} />
                ) : (
                  <ReportLedgerItem item={entry.data} campaignId={campaignId} onStatusChange={onRefresh} ordinal={i + 1} />
                )}
              </Card>
            ))}
          </div>
        </div>
      )}
      <ReportHistorySection title="Completed" section="completed" moves={completed} ledgerItems={ledgerCompleted} campaignId={campaignId} fixed />
      <ReportHistorySection title="Dismissed" moves={dismissed} ledgerItems={ledgerDismissed} campaignId={campaignId} />
    </div>
  );
}
