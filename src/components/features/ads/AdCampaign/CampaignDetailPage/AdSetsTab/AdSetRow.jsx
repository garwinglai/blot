"use client";

import { formatNumber, formatCtr, formatAdSetBudget, FrequencyBadge, objectiveHeadline, adSetHealth, StatusSwitch, STICKY_SWITCH_COL, STICKY_NAME_COL } from "../shared";
import { useMoney } from "@/contexts/CurrencyContext";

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

export default function AdSetRow({ adset, objective, recentSpend, onToggle, pendingOn, busy = false }) {
  const { insights } = adset;
  const { money, currency } = useMoney();
  const efficiency = objectiveHeadline(insights, objective, currency);
  const health = adSetHealth(adset, recentSpend);

  // Every cell centers vertically so single-line values sit in the middle of the
  // taller two-line cells (name + goal). Text left, numbers right.
  const cellClass = "p-3 align-middle border-r border-slate/10 last:border-r-0 whitespace-nowrap";

  return (
    <tr className="border-b border-slate/5 hover:bg-slate/5">
      {/* The switch leads the row: it is the only cell here you can act on, and
          it is what someone scans down the table looking for. */}
      <td className={`${cellClass} text-left ${STICKY_SWITCH_COL}`}>
        <StatusSwitch entity={adset} onToggle={onToggle} pendingOn={pendingOn} busy={busy} />
      </td>
      <td className={`${cellClass} text-left ${STICKY_NAME_COL}`}>
        <span className="font-medium text-ink line-clamp-2">{adset.name}</span>
        {/* The health note lives under the name, not beside the switch. "Not
            spending" is about this ad set, and putting it in the switch column
            would be another word about pausing next to the on/off control. */}
        {(adset.optimizationGoalDisplay || health) && (
          <p className="mt-0.5 flex items-center gap-1.5 text-[10px]">
            {adset.optimizationGoalDisplay && (
              <span className="text-slate">{adset.optimizationGoalDisplay}</span>
            )}
            {adset.optimizationGoalDisplay && health && (
              <span className="text-slate/30" aria-hidden>·</span>
            )}
            {health && <span className={health.tone}>{health.label}</span>}
          </p>
        )}
      </td>
      <td className={`${cellClass} text-left text-slate text-xs`} title="Targeting">
        {targetingOneLiner(adset.targeting)}
      </td>
      <td className={`${cellClass} text-right text-ink tabular-nums`}>{formatAdSetBudget(adset, currency)}</td>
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
