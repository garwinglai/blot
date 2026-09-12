"use client";

import { useMoney } from "@/contexts/CurrencyContext";
import { readBenchmarks } from "@/lib/ads/plan/readCampaignStrategy";

/**
 * What the industry pays, and what this business can afford to pay.
 *
 * ⚠️ THE COST-PER-RESULT ROW LEADS AND CARRIES THE BREAK-EVEN. Every other row is
 * context; this one is the bar. The industry's cost per lead is interesting, the price
 * above which a lead stops paying for itself is the number that ends the campaign.
 */
export default function Benchmarks({ planData }) {
  const { money } = useMoney();
  const b = readBenchmarks(planData);
  const rows = [];

  if (b.projectedCostLowCents && b.projectedCostHighCents) {
    rows.push({
      key: "cost_per_result",
      label: `Cost per ${b.resultNoun}`,
      value: `${money(b.projectedCostLowCents)} to ${money(b.projectedCostHighCents)}`,
      // ⚠️ THIS ROW IS A PROJECTION, NOT A PUBLISHED RANGE. It reads off
      // `projected_cpa_range_cents`, which is what Blot expects THIS campaign to do,
      // while every row under it reads off `expected_bands`, which are cited industry
      // figures. Sitting in one table under one heading they looked like the same
      // kind of number, so the note names which it is. The empty source cell beside
      // it then reads as meaningful rather than missing.
      note: b.breakEvenPerResultCents
        ? `Blot projects this at your budget. It has to stay under ${money(b.breakEvenPerResultCents)} to pay for itself.`
        : "Blot projects this at your budget.",
      lead: true,
    });
  }
  for (const r of b.rows) {
    rows.push({
      key: r.key,
      label: r.label,
      value: formatRange(r.low, r.high, r.unit),
      sources: r.sourceCount > 0 ? r.sourceCount : null,
    });
  }
  if (!rows.length) return null;

  /**
   * ⚠️ THE SOURCE COUNT IS A COLUMN, NOT A NOTE UNDER EACH LABEL. It used to render
   * as a second line per row, so six rows carried six near-identical "3 published
   * sources" lines and the table read as prose. It stays visible rather than being
   * dropped: this reader checks the reasoning, and a benchmark with no provenance is
   * a number someone made up. It hides under 560px, where the range needs the width.
   */
  return (
    <div className="max-w-[46rem]">
      {rows.map((r, i) => (
        <div
          key={r.key}
          className={`grid grid-cols-[1fr_auto_5.5rem] items-baseline gap-x-6 py-3 @max-[560px]:grid-cols-[1fr_auto] ${i === rows.length - 1 ? "" : "border-b border-silver/20"}`}
        >
          <div className="min-w-0">
            <p className={`text-[13.5px] leading-snug text-ink ${r.lead ? "font-medium" : ""}`}>{r.label}</p>
            {r.note && <p className="mt-1 max-w-[36ch] text-[12px] leading-relaxed text-slate">{r.note}</p>}
          </div>
          <span className="whitespace-nowrap text-[14px] tabular-nums text-ink">{r.value}</span>
          <span className="whitespace-nowrap text-right text-[11px] tabular-nums text-slate @max-[560px]:hidden">
            {r.sources ? `${r.sources} source${r.sources === 1 ? "" : "s"}` : ""}
          </span>
        </div>
      ))}
    </div>
  );
}

function formatRange(low, high, unit) {
  switch (unit) {
    case "rate_pct": return fmtPctRange(low, high);
    case "cost_usd": return `$${low.toFixed(2)} to $${high.toFixed(2)}`;
    case "ratio": return `${low.toFixed(1)}x to ${high.toFixed(1)}x`;
    case "currency_cents": return `$${Math.round(low / 100).toLocaleString()} to $${Math.round(high / 100).toLocaleString()}`;
    case "count": return `${fmtCount(low)} to ${fmtCount(high)}`;
    default: return `${low} to ${high}`;
  }
}

function fmtCount(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString();
}

function fmtPctRange(low, high) {
  const max = Math.max(low, high);
  const fmt = max < 1 ? (v) => v.toFixed(2) : max < 5 ? (v) => v.toFixed(1) : (v) => String(Math.round(v));
  return `${fmt(low)}% to ${fmt(high)}%`;
}
