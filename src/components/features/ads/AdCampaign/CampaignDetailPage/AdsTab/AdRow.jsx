"use client";

import { formatCurrency, formatNumber, FrequencyBadge } from "../shared";
import CreativePreview from "./CreativePreview";

export default function AdRow({ ad }) {
  const { insights, creative } = ad;
  const statusColor = ad.status === "Active" ? "text-emerald-600" : "text-amber-600";
  const convPct =
    insights?.clicks > 0 && insights?.conversions != null
      ? `${((insights.conversions / insights.clicks) * 100).toFixed(1)}%`
      : "—";

  const cellClass = "p-3 border-r border-slate/10 last:border-r-0 whitespace-nowrap";

  return (
    <tr className="border-b border-slate/5 hover:bg-slate/5">
      <td className={`${cellClass} align-top`}>
        <CreativePreview creative={creative} />
      </td>
      <td className={`${cellClass} align-top`}>
        <span className="font-medium text-ink line-clamp-2">{ad.name}</span>
      </td>
      <td className={`${cellClass} ${statusColor}`}>{ad.status}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatCurrency(insights?.spend)}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatCurrency(insights?.costPerResult)}</td>
      <td className={`${cellClass} text-right`}>
        <FrequencyBadge frequency={insights?.frequency} />
      </td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{insights?.ctr != null ? `${Number(insights.ctr).toFixed(2)}%` : "—"}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{convPct}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatNumber(insights?.impressions)}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatNumber(insights?.reach)}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatNumber(insights?.clicks)}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatNumber(insights?.conversions)}</td>
    </tr>
  );
}
