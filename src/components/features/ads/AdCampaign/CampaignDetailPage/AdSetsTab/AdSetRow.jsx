"use client";

import { formatCurrency, formatNumber, formatAdSetBudget, FrequencyBadge, objectiveHeadline } from "../shared";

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

// Delivery health that Status alone doesn't show — a "Learning limited" or
// flagged ad set is a problem the user needs to see in the table, not just the card.
function healthNote(adset) {
  if (adset.hasIssues) return { label: "Issue", tone: "text-apricot-deep" };
  if (adset.isLearning) {
    return {
      label: adset.learningStatus === "LEARNING_LIMITED" ? "Learning limited" : "Learning",
      tone: "text-slate/70",
    };
  }
  return null;
}

export default function AdSetRow({ adset, objective }) {
  const { insights } = adset;
  const statusColor = adset.status === "Active" ? "text-emerald-600" : "text-amber-600";
  const efficiency = objectiveHeadline(insights, objective);
  const health = healthNote(adset);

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
      <td className={`${cellClass} align-top`}>
        <span className={statusColor}>{adset.status}</span>
        {health && <p className={`text-[10px] mt-0.5 ${health.tone}`}>{health.label}</p>}
      </td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatAdSetBudget(adset)}</td>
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
