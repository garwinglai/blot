"use client";

import { useEffect, useState } from "react";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import BlotMascot from "@/components/ui/Icons/BlotMascot";
import ReportActionItem from "./ReportActionItem";
import ReportLinkedMove from "./ReportLinkedMove";
import ReportLedgerItem from "./ReportLedgerItem";
import ReportQuestionItem from "./ReportQuestionItem";
import ReportPlatformItem from "./ReportPlatformItem";
import ReportAccountCapItem from "./ReportAccountCapItem";
import ReportHistorySection from "./ReportHistorySection";
import MoveSection, { MoveCard as Card } from "./MoveSection";
import SortMenu from "./SortMenu";
import { SORTERS, groupMoves } from "./moveSort";

/**
 * What to do next, in the moves drawer that rides under every campaign tab (see MovesDrawer).
 *
 * Three blocks, each one column of cards in Blot's ranked order (sortable to Newest):
 * - Actions: the changes Blot recommends. Operational blockers (account cap) and platform nudges
 *   (link product) pin on top, then executable moves and advisory checks merged into one list.
 * - Questions: what Blot needs the owner to tell it, answered right on the card.
 * - Completed, then a folded Dismissed.
 * While the analysis streams the moves aren't ready, so a working state shows.
 *
 * ⚠️ ONE COLUMN, NEVER A GRID. Two cards to a line read as options to weigh rather than a list to
 * work down. The owner asked for separate cards (2026-10-28) once it moved into its own drawer.
 */
export default function ReportMoves({ streaming, refreshing = false, accountCap = null, platform = [], executable = [], ledger = [], questions = [], dismissed = [], ledgerDismissed = [], completed = [], ledgerCompleted = [], analyzedAt = null, campaignId, onRefresh, onPlatformCta }) {
  const [sort, setSort] = useState("important");
  // Every fresh analysis (new computed_at) snaps the sort back to most-important, so a reanalyze
  // always returns to the full priority view even if the owner switched to Newest last run.
  // The drawer this sits in re-opens on the same signal.
  useEffect(() => { setSort("important"); }, [analyzedAt]);

  if (streaming) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-slate/12 bg-slate/[0.02] px-4 py-12 text-center">
        <BlotMascot className="w-11 h-11" />
        <p className="text-[12px] text-slate">Blot is working out your moves…</p>
      </div>
    );
  }

  // Linked moves collapse into ONE entry first (see ReportLinkedMove): they are a single
  // decision, so they take a single slot and sort by their best-ranked member.
  const board = [
    ...groupMoves(executable),
    ...ledger.map((l) => ({ _type: "ledger", data: l })),
  ].sort((x, y) => SORTERS[sort](x.data, y.data));
  const asked = [...questions].sort(SORTERS[sort]);

  const actionTotal = (accountCap ? 1 : 0) + platform.length + board.length;
  const historyCount = dismissed.length + ledgerDismissed.length + completed.length + ledgerCompleted.length;
  if (actionTotal === 0 && asked.length === 0 && historyCount === 0) return null;

  // The sort rides on whichever live block comes first, and orders both.
  const controls = (
    <div className="flex items-center gap-3">
      {refreshing && (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate">
          <ArrowPathIcon className="w-3 h-3 animate-spin" aria-hidden="true" />
          Saving…
        </span>
      )}
      <SortMenu value={sort} onChange={setSort} />
    </div>
  );

  return (
    <div>
      {actionTotal > 0 && (
        <MoveSection title="Actions" section="actions" controls={controls}>
          {accountCap && (
            <Card>
              <ReportAccountCapItem finding={accountCap} campaignId={campaignId} />
            </Card>
          )}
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
        </MoveSection>
      )}
      {asked.length > 0 && (
        <MoveSection title="Questions" section="questions" first={actionTotal === 0} controls={actionTotal === 0 ? controls : null}>
          {asked.map((q, i) => (
            <Card key={q.id}>
              <ReportQuestionItem item={q} campaignId={campaignId} onStatusChange={onRefresh} ordinal={i + 1} />
            </Card>
          ))}
        </MoveSection>
      )}
      <ReportHistorySection title="Completed" section="completed" moves={completed} ledgerItems={ledgerCompleted} campaignId={campaignId} fixed />
      <ReportHistorySection title="Dismissed" moves={dismissed} ledgerItems={ledgerDismissed} campaignId={campaignId} />
    </div>
  );
}
