"use client";

import { useMoney } from "@/contexts/CurrencyContext";
import { readStrategyFacts } from "@/lib/ads/plan/readCampaignStrategy";

/**
 * The four facts an owner checks before reading anything else: what it costs, what it
 * is for, how long it runs, and what Meta is being told to chase.
 *
 * ⚠️ No cards, no grid of tiles. Four short lines with quiet labels, so the
 * values are what the eye lands on. A dashboard of stat tiles reads as a
 * report of what happened rather than a statement of what will.
 */
export default function StrategyFacts({ planData, product }) {
  const { money } = useMoney();
  const f = readStrategyFacts(planData, product);

  const rows = [
    f.dailyBudgetCents ? {
      label: "Budget",
      value: `${money(f.dailyBudgetCents)} a day`,
      note: f.durationDays && f.totalSpendCents
        ? `${money(f.totalSpendCents)} over ${f.durationDays} days`
        : null,
    } : null,
    f.goal ? {
      label: "Goal",
      value: f.productName ? `${cap(f.goal)} for ${f.productName}` : cap(f.goal),
      note: null,
    } : null,
    // ⚠️ The range is the hedge. `confidence: "low"` is the common case, since
    // most plans are priced off category benchmarks, not this account's own
    // history, so a flat number would read as a commitment Blot can't back.
    f.expectedResultsLow && f.expectedResultsHigh && f.durationDays ? {
      label: "What to expect",
      value: `${f.expectedResultsLow} to ${f.expectedResultsHigh} ${f.resultNoun}s over ${f.durationDays} days`,
      note: f.projectionIsEstimate
        ? "An estimate from published benchmarks for this category, not a promise. Your own numbers replace it once the campaign has data."
        : null,
    } : null,
    f.optimizationPlain ? {
      label: "Meta optimizes for",
      value: f.optimizationPlain,
      note: "Meta spends the budget on the people most likely to do this, so it decides who sees the ads.",
    } : null,
  ].filter(Boolean);

  if (!rows.length) return null;

  // ⚠️ 10rem label column. "Meta optimizes for" is the longest label and needs
  // the width to stay on one line, or its value falls out of alignment with
  // the rows above it. Widen the column rather than shortening the label.
  return (
    <dl className="space-y-5">
      {rows.map((r) => (
        <div key={r.label} className="grid grid-cols-[10rem_1fr] gap-4 @max-[560px]:grid-cols-1 @max-[560px]:gap-1">
          <dt className="font-mono text-[10.5px] font-medium uppercase tracking-[0.13em] text-slate pt-[5px]">
            {r.label}
          </dt>
          <dd className="min-w-0">
            <p className="text-[15px] leading-snug text-ink">{r.value}</p>
            {r.note && <p className="mt-1 text-[12.5px] leading-relaxed text-slate">{r.note}</p>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
