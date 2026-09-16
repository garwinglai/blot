"use client";

import { useMoney } from "@/contexts/CurrencyContext";
import { readStrategyFacts } from "@/lib/ads/plan/readCampaignStrategy";

/**
 * The Summary: the facts an owner checks before reading anything else, as a grid of
 * short label and value pairs.
 *
 * ⚠️ A grid of plain cells, not stat tiles. The values are facts about what will
 * happen, and tiles with fills read as a report of what already did.
 *
 * ⚠️ The expected results cell spans the row. Its caveat is a sentence, and a range
 * of results with no "estimate" beside it reads as a commitment Blot cannot back.
 */
export default function StrategyFacts({ planData, product, angleCount = 0 }) {
  const { money } = useMoney();
  const f = readStrategyFacts(planData, product);

  const cells = [
    f.dailyBudgetCents && { label: "Daily budget", value: money(f.dailyBudgetCents) },
    f.totalSpendCents && {
      label: "Planned spend",
      value: money(f.totalSpendCents),
      note: f.durationDays ? `over ${f.durationDays} days` : null,
    },
    f.durationDays && { label: "Length", value: `${f.durationDays} days` },
    f.goal && { label: "Goal", value: cap(f.productName ? `${f.goal} for ${f.productName}` : f.goal) },
    f.optimizationPlain && { label: "Meta optimizes for", value: cap(f.optimizationPlain) },
    angleCount > 0 && {
      label: "Ad angles",
      value: `${angleCount} tested`,
      note: angleCount > 1 ? "same audience, same budget" : null,
    },
    f.expectedResultsLow && f.expectedResultsHigh && {
      label: "Expected results",
      value: `${f.expectedResultsLow} to ${f.expectedResultsHigh} ${f.resultNoun}s`,
      note: f.projectionIsEstimate
        ? "An estimate from published benchmarks for this category, not a promise. Your own numbers replace it once the campaign has data."
        : null,
      wide: true,
    },
  ].filter(Boolean);

  if (!cells.length) return null;

  return (
    <dl className="mt-3 grid grid-cols-3 border-t border-silver/35 tabular-nums @max-[560px]:grid-cols-2">
      {cells.map((c) => (
        <div key={c.label} className={`border-b border-silver/35 py-3 pr-4 ${c.wide ? "col-span-full" : ""}`}>
          <dt className="text-[12px] text-slate">{c.label}</dt>
          <dd className="mt-0.5 text-[15px] font-medium leading-snug text-ink">{c.value}</dd>
          {c.note && <dd className="mt-0.5 max-w-[60ch] text-[12px] leading-relaxed text-slate">{c.note}</dd>}
        </div>
      ))}
    </dl>
  );
}

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
