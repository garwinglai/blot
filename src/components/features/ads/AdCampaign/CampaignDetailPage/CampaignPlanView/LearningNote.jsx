"use client";

import { useMoney } from "@/contexts/CurrencyContext";
import { readPlanLearning } from "@/lib/ads/plan/readPlanLearning";

/**
 * The one thing worth knowing before funding this that is not a blocker: the budget is
 * below the pace Meta needs to settle, so costs will swing more than they have to.
 *
 * ⚠️ NO JARGON, AND THE PAGE'S OWN TEST ENFORCES IT. "Learning phase" is the term every
 * dashboard uses and it means nothing to someone who has not met it, so this says what
 * actually happens instead. The daily figure that would clear it is the point of the note:
 * a caution with no number attached is a shrug.
 *
 * Renders nothing when the budget clears the bar, which is readPlanLearning's decision.
 */
export default function LearningNote({ planData }) {
  const { money } = useMoney();
  const l = readPlanLearning(planData);
  if (!l) return null;

  return (
    <section className="mt-8">
      <div className="rounded-r-sm border-l-2 border-amber-deep bg-card py-4 pl-4 pr-5">
        <p className="max-w-[76ch] text-[13.5px] leading-relaxed text-ink">
          <span className="font-semibold">Worth knowing before you launch.</span>{" "}
          At {money(l.dailyBudgetCents)} a day you get about {Math.round(l.weeklyResults)}{" "}
          {l.resultNounPlural} a week. Meta needs {l.barPerWeek} in a week to finish working out
          who to show your ads to, so your costs will swing more than they need to.{" "}
          <span className="font-semibold">{money(l.floorDailyCents)} a day</span> would get you there.
        </p>
      </div>
    </section>
  );
}
