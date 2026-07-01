"use client";

import { ArrowPathIcon } from "@heroicons/react/24/outline";
import BlotMascot from "@/components/ui/Icons/BlotMascot";
import ReportActionItem from "./ReportActionItem";
import ReportLedgerItem from "./ReportLedgerItem";
import ReportPlatformItem from "./ReportPlatformItem";
import ReportAccountCapItem from "./ReportAccountCapItem";
import ReportDismissed from "./ReportDismissed";

const HEADER = "text-[11px] font-semibold uppercase tracking-[0.08em] text-slate";

function Card({ children }) {
  return <div className="rounded-xl border border-slate/12 bg-paper px-3.5 py-3">{children}</div>;
}

/**
 * The actions sidebar (col 2) — every next step the owner can take, as compact cards:
 * platform moves (link product), executable moves (Approve acts on Meta), and advisory
 * checks (Ask Blot). Each card shows only the directive; the reasoning lives in chat. While
 * the analysis streams the moves aren't ready (they need the guard + a DB round-trip), so we
 * show a Blot working state instead.
 */
export default function ReportMoves({ streaming, refreshing = false, accountCap = null, platform = [], executable = [], ledger = [], dismissed = [], ledgerDismissed = [], campaignId, onRefresh, onPlatformCta }) {
  if (streaming) {
    return (
      <div>
        <p className={`${HEADER} mb-4`}>Recommended moves</p>
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-slate/12 bg-slate/[0.02] px-4 py-12 text-center">
          <BlotMascot className="w-11 h-11" />
          <p className="text-[12px] text-slate">Blot is working out your moves…</p>
        </div>
      </div>
    );
  }

  const total = (accountCap ? 1 : 0) + platform.length + executable.length + ledger.length;
  // Nothing to show at all — no live moves and no dismissed history.
  if (total === 0 && dismissed.length === 0 && ledgerDismissed.length === 0) return null;

  return (
    <div>
      {total > 0 && (
        <>
          <div className="mb-4 flex items-center gap-2">
            <p className={HEADER}>Recommended moves</p>
            <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-plum/10 px-1.5 text-[11px] font-semibold tabular-nums text-plum">
              {total}
            </span>
            {refreshing && (
              <span className="ml-auto inline-flex items-center gap-1 text-[11px] font-medium text-slate">
                <ArrowPathIcon className="w-3 h-3 animate-spin" aria-hidden="true" />
                Saving…
              </span>
            )}
          </div>
          <div className="space-y-3">
            {accountCap && <ReportAccountCapItem finding={accountCap} campaignId={campaignId} />}
            {platform.map((p) => (
              <Card key={p.id}>
                <ReportPlatformItem finding={p} onAction={onPlatformCta} />
              </Card>
            ))}
            {executable.map((a) => (
              <Card key={a.id}>
                <ReportActionItem action={a} campaignId={campaignId} onStatusChange={onRefresh} />
              </Card>
            ))}
            {ledger.map((item) => (
              <Card key={item.id}>
                <ReportLedgerItem item={item} campaignId={campaignId} onStatusChange={onRefresh} />
              </Card>
            ))}
          </div>
        </>
      )}
      <ReportDismissed items={dismissed} ledgerItems={ledgerDismissed} campaignId={campaignId} />
    </div>
  );
}
