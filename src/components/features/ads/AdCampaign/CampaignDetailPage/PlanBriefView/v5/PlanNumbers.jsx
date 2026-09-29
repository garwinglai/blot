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

  // Whole dollars from $10 up keep the title short. Below that, two decimals like Ads Manager
  // ($0.55 a visit, $0.04 an engagement), where dropping the cents would print $1 or $0.
  const $ = (cents) => money(cents, { precision: cents < 1000 ? "exact" : "whole" });
  const span = ({ low, high }, fmt) => (low === high ? fmt(low) : `${fmt(low)}–${fmt(high)}`);
  const per = `/${n.unit.short}`;
  const plural = n.unit.plural;
  const count = formatCount;
  const g = n.goal;

  const goalResults = g.or_better ? `${count(g.results.high)}+ ${plural}` : `${span(g.results, count)} ${plural}`;
  const goalCost = g.or_better ? `≤${$(g.cost.low)}${per}` : `${span(g.cost, $)}${per}`;
  const goalReturn = g.roas ? ` · $${g.roas.toFixed(2)}+ per $1` : "";

  return (
    <div className="mt-4">
      <div className="grid grid-cols-2 gap-4">
        {n.expected && (
          <Figure label={`Expected${n.window_days ? ` · ${n.window_days} days` : ""}`}
            main={`${n.expected.results.low === n.expected.results.high ? "~" : ""}${span(n.expected.results, count)} ${plural}`}
            sub={`${span(n.expected.cost, $)}${per}`} />
        )}
        <Figure label="Goal" accent main={goalResults} sub={`${goalCost}${goalReturn}`} />
      </div>
      {g.break_even_cents && (
        <p className="mt-2 text-[12px] text-slate">
          Break-even is {$(g.break_even_cents)}{per}. The best the market has shown is {$(g.realistic_cents)}.
        </p>
      )}
      <p className="mt-2 text-[12px] text-slate">Estimates from benchmarks and past campaigns. Only real results are dependable.</p>
    </div>
  );
}

function Figure({ label, main, sub, accent = false }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate">{label}</p>
      <p className={`mt-0.5 text-[16px] font-semibold tabular-nums ${accent ? "text-plum" : "text-ink"}`}>{main}</p>
      <p className="text-[12.5px] tabular-nums text-slate">{sub}</p>
    </div>
  );
}
