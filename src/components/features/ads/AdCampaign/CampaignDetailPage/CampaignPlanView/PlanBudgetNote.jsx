"use client";

import { useMoney } from "@/contexts/CurrencyContext";
import { readPlanBudget } from "@/lib/ads/plan/readPlanBudget";
import { T_LEAD, T_META, T_SUB } from "./planType";

const TONE = {
  sage: "bg-sage/12 text-sage-deep",
  amber: "bg-amber/15 text-amber-deep",
};

/**
 * What this budget buys, said as arithmetic anyone can check.
 *
 * ⚠️ THE MATH IS ON SCREEN BECAUSE THE CONCLUSION IS ONLY WORTH AS MUCH AS ITS INPUTS. "Roughly
 * 15 signups" asks to be trusted; "$50 a day for 30 days is $1,500, and at about $94 each that
 * is roughly 15" can be checked in your head, and the owner can see instantly which number to
 * argue with. It is also the only place the goal cost appears as a plain per-result price.
 *
 * ⚠️ NO PERCENTAGES, NO "CPA", NO "LEARNING PHASE". This is the first block under the title and
 * the first thing anyone reads on the page.
 */
export default function PlanBudgetNote({ planData }) {
  const { money } = useMoney();
  const b = readPlanBudget(planData);
  if (!b) return null;

  const noun = b.expected === 1 ? b.resultNoun : b.resultNounPlural;

  return (
    <div className="mt-6 rounded-lg bg-card px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
        <span className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${TONE[b.tone]}`}>{b.label}</span>
        <span className={`tabular-nums ${T_META}`}>
          {money(b.dailyCents)} a day for {b.days} days is {money(b.totalCents)}
        </span>
      </div>
      {/* ⚠️ The per-week pace is the Goal section's line, not this one. Both were saying it and
          the page read as though it were making the point twice. */}
      <p className={`mt-2.5 max-w-[60ch] ${T_LEAD}`}>
        At about <strong className="font-semibold">{money(b.costCents)}</strong> a {b.resultNoun}, that is roughly{" "}
        <strong className="font-semibold tabular-nums">{b.expected} {noun}</strong>.
      </p>
      {b.why && <p className={`mt-2.5 max-w-[72ch] ${T_SUB}`}>{b.why}</p>}
    </div>
  );
}
