"use client";

import { formatNumber, formatCtr, FrequencyBadge, objectiveHeadline, StatusSwitch, STICKY_SWITCH_COL, STICKY_NAME_COL } from "../shared";
import { useMoney } from "@/contexts/CurrencyContext";
import CreativePreview from "./CreativePreview";

export default function AdRow({ ad, objective, onToggle, pendingOn, busy = false }) {
  const { insights, creative } = ad;
  const { money, currency } = useMoney();
  const efficiency = objectiveHeadline(insights, objective, currency);

  // Every cell centers vertically so single-line values sit in the middle of the
  // tall creative thumbnail. Text columns left, numbers right.
  const cellClass = "p-3 align-middle border-r border-slate/10 last:border-r-0 whitespace-nowrap";

  return (
    <tr className="border-b border-slate/5 hover:bg-slate/5">
      {/* The switch leads the row: it is the only cell here you can act on, and
          it is what someone scans down the table looking for. */}
      <td className={`${cellClass} text-left ${STICKY_SWITCH_COL}`}>
        <StatusSwitch entity={ad} onToggle={onToggle} pendingOn={pendingOn} busy={busy} />
      </td>
      <td className={`${cellClass} text-left ${STICKY_NAME_COL}`}>
        <CreativePreview creative={creative} />
      </td>
      <td className={`${cellClass} text-left`}>
        <span className="font-medium text-ink line-clamp-2">{ad.name}</span>
        {/* The one thing Meta's status column used to carry that the switch
            cannot: a flagged ad, which an owner needs to see whether it is on
            or off. The words it replaced ("Paused", "Campaign Paused") only
            restated the switch sitting two cells to the left. */}
        {ad.hasIssues && <p className="mt-0.5 text-[10px] text-apricot-deep">Issue</p>}
      </td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{money(insights?.spend, { precision: "exact" })}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{efficiency.value}</td>
      <td className={`${cellClass} text-right`}>
        <FrequencyBadge frequency={insights?.frequency} />
      </td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatCtr(insights)}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatNumber(insights?.impressions)}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatNumber(insights?.reach)}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatNumber(insights?.clicks)}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatNumber(insights?.conversions)}</td>
    </tr>
  );
}
