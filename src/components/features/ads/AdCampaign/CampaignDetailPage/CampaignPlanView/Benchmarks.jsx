"use client";

import { useMoney } from "@/contexts/CurrencyContext";
import { readBenchmarks } from "@/lib/ads/plan/readCampaignStrategy";
import PlanTable, { CELL, MUTED } from "./PlanTable";
import { formatRange } from "./formatRange";

/**
 * The numbers to hold the campaign against, one row each.
 *
 * ⚠️ The cost per result row leads and carries the break-even. It is Blot's projection
 * (`projected_cpa_range_cents`), not a published range like the rows under it, so its
 * source says "Blot" and its note says what it has to stay under to pay for itself.
 */
export default function Benchmarks({ planData }) {
  const { money } = useMoney();
  const b = readBenchmarks(planData);
  const rows = [];

  if (b.projectedCostLowCents && b.projectedCostHighCents) {
    rows.push({
      key: "cost_per_result",
      label: `Cost per ${b.resultNoun}`,
      note: b.breakEvenPerResultCents
        ? `Blot projects this at your budget. It has to stay under ${money(b.breakEvenPerResultCents)} to pay for itself.`
        : "Blot projects this at your budget.",
      value: `${money(b.projectedCostLowCents)} to ${money(b.projectedCostHighCents)}`,
      better: "lower",
      source: "Blot",
    });
  }
  for (const r of b.rows) {
    rows.push({
      key: r.key,
      label: r.label,
      value: formatRange(r.low, r.high, r.unit),
      better: r.better,
      source: r.sourceCount > 0 ? `${r.sourceCount} source${r.sourceCount === 1 ? "" : "s"}` : "",
    });
  }
  if (!rows.length) return null;

  return (
    <PlanTable
      head={[{ label: "Metric" }, { label: "Range", className: "text-right" }, { label: "Better if", className: "text-right" }, { label: "Source", className: "text-right" }]}
      minWidth="30rem"
    >
      {rows.map((r) => (
        <tr key={r.key}>
          <td className={CELL}>
            <p className={r.note ? "font-medium" : ""}>{r.label}</p>
            {r.note && <p className={`mt-0.5 max-w-[40ch] text-[12px] leading-relaxed ${MUTED}`}>{r.note}</p>}
          </td>
          <td className={`${CELL} whitespace-nowrap text-right font-medium tabular-nums`}>{r.value}</td>
          <td className={`${CELL} text-right ${MUTED}`}>{r.better ? cap(r.better) : ""}</td>
          <td className={`${CELL} whitespace-nowrap text-right tabular-nums ${MUTED}`}>{r.source}</td>
        </tr>
      ))}
    </PlanTable>
  );
}

const cap = (s) => s[0].toUpperCase() + s.slice(1);
