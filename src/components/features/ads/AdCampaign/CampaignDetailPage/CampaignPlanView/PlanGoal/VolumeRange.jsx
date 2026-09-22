"use client";

import { useMoney } from "@/contexts/CurrencyContext";

/**
 * What the budget buys across the cost range, cheapest case widest.
 *
 * ⚠️ THREE CASES, NOT A POINT ESTIMATE. An upper-funnel plan rarely carries a goal cost
 * at all (the live traffic plan carries no commitment), so a single number would be one
 * invented for the page. The band is what is actually known.
 */
export default function VolumeRange({ goal }) {
  const { money } = useMoney();
  const { costRange, volume, resultNounPlural } = goal;
  const rows = [
    { key: "high", cents: costRange.highCents, count: volume.fewest, tone: "bg-silver" },
    { key: "mid", cents: costRange.midCents, count: volume.middle, tone: "bg-plum" },
    { key: "low", cents: costRange.lowCents, count: volume.most, tone: "bg-grape" },
  ].filter((r) => r.cents && r.count);
  if (!rows.length) return null;
  const most = Math.max(...rows.map((r) => r.count));

  return (
    <dl className="mt-4 flex flex-col gap-2">
      {rows.map((row) => (
        <div key={row.key} className="grid grid-cols-[minmax(7rem,11rem)_1fr_minmax(4.5rem,7rem)] items-center gap-3">
          <dt className="text-[13px] leading-snug text-slate">If one costs {money(row.cents)}</dt>
          <div className="h-5 w-full">
            <div className={`h-full rounded-[3px] ${row.tone}`} style={{ width: `${Math.max((row.count / most) * 100, 1.5)}%` }} />
          </div>
          <dd className="text-right text-[14px] font-semibold tabular-nums text-ink">
            {row.count} {resultNounPlural}
          </dd>
        </div>
      ))}
    </dl>
  );
}
