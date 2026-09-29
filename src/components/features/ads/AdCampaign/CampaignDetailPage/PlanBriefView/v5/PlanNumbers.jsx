"use client";

import { useMoney } from "@/contexts/CurrencyContext";
import { readPlanNumbers } from "@/lib/ads/plan/readPlanNumbers";
import { formatCount } from "@/lib/utils/formatting";

/**
 * The plan's two numbers under the campaign's name: what the budget is expected to buy, and the goal.
 * Ranges, never points, because both are estimates until real results land (readPlanNumbers).
 */
export default function PlanNumbers({ planData }) {
  const { money } = useMoney();
  const n = readPlanNumbers(planData);
  if (!n?.goal?.cost?.low) {
    // Nothing priced a result, and the plan says so rather than showing no numbers in silence.
    return planData?.unpriced ? (
      <p className="mt-4 text-[12.5px] text-slate">
        No past campaign or published benchmark prices this campaign yet, so there is no expected cost or goal. The first real results will show what a result costs.
      </p>
    ) : null;
  }

  // Whole dollars from $10 up keep it short. Below that, two decimals like Ads Manager.
  const $ = (cents) => money(cents, { precision: cents < 1000 ? "exact" : "whole" });
  const span = ({ low, high }, fmt) => (low === high ? fmt(low) : `${fmt(low)}–${fmt(high)}`);
  // An awareness cost is per 1,000 people; every other cost is per result, so "each" says it.
  const per = n.unit.short === "1k people" ? "per 1k people" : "each";
  const g = n.goal;

  return (
    <div className="@container mt-4">
      {/* Side by side only when the panel is wide enough for both; the card, not the screen, decides. */}
      <div className="grid grid-cols-1 divide-y divide-hairline/70 rounded-xl border border-hairline/70 bg-card @sm:grid-cols-2 @sm:divide-x @sm:divide-y-0">
        {n.expected && (
          <Figure label={`Expected${n.window_days ? ` · ${n.window_days} days` : ""}`}
            count={span(n.expected.results, formatCount)} noun={n.unit.plural}
            cost={`${span(n.expected.cost, $)} ${per}`} />
        )}
        <Figure label="Goal" accent
          count={g.or_better ? `${formatCount(g.results.high)}+` : span(g.results, formatCount)} noun={n.unit.plural}
          cost={`${g.or_better ? `≤${$(g.cost.low)}` : span(g.cost, $)} ${per}${g.roas ? ` · $${g.roas.toFixed(2)}+ per $1` : ""}`} />
      </div>
      {g.break_even_cents && (
        <p className="mt-2 text-[12px] text-slate">
          Break-even is {$(g.break_even_cents)} per {n.unit.noun}. The best the market has shown is {$(g.realistic_cents)}.
        </p>
      )}
      <p className="mt-2 text-[12px] text-slate">Estimates. Only real results are dependable.</p>
    </div>
  );
}

function Figure({ label, count, noun, cost, accent = false }) {
  return (
    <div className="min-w-0 px-4 py-3.5">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate">{label}</p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-1.5 leading-tight">
        <span className={`whitespace-nowrap text-[20px] font-semibold tabular-nums ${accent ? "text-plum" : "text-ink"}`}>{count}</span>
        <span className="whitespace-nowrap text-[13px] text-slate">{noun}</span>
      </p>
      <p className="mt-0.5 text-[12.5px] tabular-nums text-slate">{cost}</p>
    </div>
  );
}
