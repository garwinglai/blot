"use client";

import { formatCurrency, formatNumber, FrequencyBadge, objectiveHeadline, STICKY_FIRST_COL } from "../shared";
import CreativePreview from "./CreativePreview";

export default function AdRow({ ad, objective }) {
  const { insights, creative } = ad;
  const statusColor = ad.status === "Active" ? "text-emerald-600" : "text-amber-600";
  const efficiency = objectiveHeadline(insights, objective);

  // Every cell centers vertically so single-line values sit in the middle of the
  // tall creative thumbnail. Text columns left, numbers right.
  const cellClass = "p-3 align-middle border-r border-slate/10 last:border-r-0 whitespace-nowrap";

  return (
    <tr className="border-b border-slate/5 hover:bg-slate/5">
      <td className={`${cellClass} text-left ${STICKY_FIRST_COL}`}>
        <CreativePreview creative={creative} />
      </td>
      <td className={`${cellClass} text-left`}>
        <span className="font-medium text-ink line-clamp-2">{ad.name}</span>
      </td>
      <td className={`${cellClass} text-left ${statusColor}`}>{ad.status}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatCurrency(insights?.spend)}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{efficiency.value}</td>
      <td className={`${cellClass} text-right`}>
        <FrequencyBadge frequency={insights?.frequency} />
      </td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{insights?.ctr != null ? `${Number(insights.ctr).toFixed(2)}%` : "—"}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatNumber(insights?.impressions)}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatNumber(insights?.reach)}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatNumber(insights?.clicks)}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatNumber(insights?.conversions)}</td>
    </tr>
  );
}
