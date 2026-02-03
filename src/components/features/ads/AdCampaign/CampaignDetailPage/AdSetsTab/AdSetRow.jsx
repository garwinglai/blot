"use client";

import { formatCurrency, formatNumber, FrequencyBadge } from "../shared";

function targetingOneLiner(targeting) {
  if (!targeting) return "—";
  const age = `${targeting.ageMin ?? 18}-${targeting.ageMax ?? 65}`;
  const locs = (targeting.locations || [])
    .slice(0, 4)
    .map((l) => l.value || l.key || l.name)
    .filter(Boolean);
  const locStr = locs.length ? locs.join(", ") : null;
  return locStr ? `${age}, ${locStr}` : age;
}

export default function AdSetRow({ adset }) {
  const { insights } = adset;
  const statusColor = adset.status === "Active" ? "text-emerald-600" : "text-amber-600";
  const convPct =
    insights?.clicks > 0 && insights?.conversions != null
      ? `${((insights.conversions / insights.clicks) * 100).toFixed(1)}%`
      : "—";

  const cellClass = "p-3 border-r border-slate/10 last:border-r-0 whitespace-nowrap";

  return (
    <tr className="border-b border-slate/5 hover:bg-slate/5">
      <td className={`${cellClass} align-top`}>
        <span className="font-medium text-ink line-clamp-2">{adset.name}</span>
        {adset.optimizationGoalDisplay && (
          <p className="text-[10px] text-slate/70 mt-0.5">{adset.optimizationGoalDisplay}</p>
        )}
      </td>
      <td className={`${cellClass} text-slate/80 text-xs`} title="Targeting">
        {targetingOneLiner(adset.targeting)}
      </td>
      <td className={`${cellClass} ${statusColor}`}>{adset.status}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatCurrency(insights?.spend)}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatCurrency(insights?.costPerResult)}</td>
      <td className={`${cellClass} text-right`}>
        <FrequencyBadge frequency={insights?.frequency} />
      </td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{convPct}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{insights?.ctr != null ? `${Number(insights.ctr).toFixed(2)}%` : "—"}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatNumber(insights?.impressions)}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatNumber(insights?.reach)}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatNumber(insights?.clicks)}</td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatNumber(insights?.conversions)}</td>
    </tr>
  );
}
