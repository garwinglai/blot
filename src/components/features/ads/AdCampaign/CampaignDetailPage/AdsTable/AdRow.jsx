"use client";

import { formatCurrency, formatNumber } from "../shared";

export default function AdRow({ ad, isTop }) {
  const { insights } = ad;
  const statusColor = ad.status === "Active" ? "text-emerald-600" : "text-amber-600";

  const cellClass = "p-3 border-r border-slate/10 last:border-r-0";

  return (
    <tr className="border-b border-slate/5 hover:bg-slate/5">
      <td className={`${cellClass} align-top`}>
        <span className="text-slate line-clamp-2">{ad.adsetName || "—"}</span>
      </td>
      <td className={`${cellClass} align-top`}>
        <div className="flex items-start gap-2">
          {isTop && <span title="Top Performer" className="shrink-0 mt-0.5">🏆</span>}
          <span className="font-medium text-ink line-clamp-2">{ad.name}</span>
        </div>
      </td>
      <td className={`${cellClass} ${statusColor}`}>{ad.status}</td>
      <td className={`${cellClass} text-right text-ink`}>{formatCurrency(insights?.spend)}</td>
      <td className={`${cellClass} text-right text-ink`}>{formatNumber(insights?.conversions)}</td>
      <td className={`${cellClass} text-right text-ink`}>{insights?.ctr ? `${insights.ctr.toFixed(2)}%` : "0%"}</td>
      <td className="p-3 text-right text-slate">{formatNumber(insights?.clicks)}</td>
    </tr>
  );
}
