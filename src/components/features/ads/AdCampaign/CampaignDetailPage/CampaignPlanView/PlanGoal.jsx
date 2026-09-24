"use client";

import { useMoney } from "@/contexts/CurrencyContext";
import { readPlanGoal } from "@/lib/ads/plan/readPlanGoal";
import { readPlanBudget } from "@/lib/ads/plan/readPlanBudget";
import { readTestReach } from "@/lib/ads/plan/readTestReach";
import ReportSection from "./ReportSection";
import PlanRow from "./PlanRow";
import { T_STATEMENT, T_ROW } from "./planType";

/**
 * What Blot is trying to do with this money, what it is aiming at, and how it will get there.
 *
 * ⚠️ NOTHING IS BOLDED INSIDE A SENTENCE. Three bolded figures in one paragraph ($94.12, the
 * weekly pace, the total) told the eye that everything mattered, which reads the same as
 * nothing mattering, and left the block looking like torn newsprint. The numbers are the only
 * numbers in the sentence; they do not need marking to be found.
 *
 * ⚠️ THE BUDGET WARNING IS A LABEL, NOT A PILL. It was the only filled chip on the page. It now
 * sits in the same label column as every other list's label, coloured only when the budget will
 * not clear learning, which is the single use of a signal colour on this page.
 *
 * ⚠️ NO CLAIM ABOUT MOVING BUDGET. This once said "and put the money behind whichever brings
 * leads cheaper", which under campaign budget optimisation is Meta's job, not Blot's. Blot
 * chooses what to test; claiming the allocation would describe work it does not do.
 */
export default function PlanGoal({ planData, angleCount = 0 }) {
  const { money } = useMoney();
  const goal = readPlanGoal(planData);
  const budget = readPlanBudget(planData);
  if (!goal || !budget) return null;

  const reach = readTestReach(planData);
  const sides = reach?.sides || angleCount;
  const sideNoun = reach?.side || "angle";
  const weekNoun = budget.perWeek === 1 ? goal.resultNoun : goal.resultNounPlural;
  const totalNoun = budget.expected === 1 ? goal.resultNoun : goal.resultNounPlural;

  return (
    <ReportSection heading="Goal">
      <p className={`max-w-[58ch] ${T_STATEMENT}`}>
        Bring in as many {goal.resultNounPlural} as {money(budget.dailyCents)} a day can buy.
      </p>

      <p className={`mt-3 max-w-[64ch] tabular-nums ${T_ROW}`}>
        The industry sees about {money(goal.goalCostCents)} for one {goal.resultNoun}. At this budget
        that is about {budget.perWeek} {weekNoun} a week, and {budget.expected} {totalNoun} over the{" "}
        {budget.days} days.
      </p>

      {sides > 1 && (
        <p className={`mt-2 max-w-[64ch] ${T_ROW}`}>
          To get there I will test {sides} {sideNoun}s against each other on the same budget.
        </p>
      )}

      <div className="mt-5">
        <PlanRow label={budget.label} labelClass={budget.band === "clears" ? "" : "text-amber-deep"}>
          {budgetTruth(budget, money)}
        </PlanRow>
      </div>
    </ReportSection>
  );
}

/**
 * What this budget means for delivery, per band.
 *
 * ⚠️ THE MIDDLE ONE IS THE COMMON CASE AND IT HAS TO CARRY BOTH HALVES. Under the bar costs run
 * higher and swing more, AND the run still prices a result and trains the pixel for the next
 * campaign. Saying only the first reads as "do not bother"; saying only the second is the
 * flattery this replaced.
 */
function budgetTruth(b, money) {
  const per = b.adSets > 1 ? ` (${b.perAdSetPerWeek} per ad set)` : "";
  if (b.band === "clears") {
    return `About ${b.perWeek} ${plural(b)} a week${per} clears the ${b.barPerWeek} an ad set needs to leave `
      + "learning, so delivery settles and your costs stop swinging.";
  }
  if (b.band === "limited") {
    return `About ${b.perWeek} ${plural(b)} a week${per} is under the ${b.barPerWeek} an ad set needs to leave `
      + "learning, so costs will run higher and move around more than they would at scale"
      + `${b.clearingDailyCents ? ` (clearing it would take about ${money(b.clearingDailyCents)} a day)` : ""}. `
      + `It is still enough to learn what a ${b.resultNoun} really costs you, and it trains your pixel, `
      + "which makes the next campaign cheaper.";
  }
  return `About ${b.expected} ${plural(b)} over ${b.days} days is under the ${b.resultsToPriceOne} it takes to `
    + `know what a ${b.resultNoun} costs, so expect no verdict from this run. It still trains your pixel, `
    + "which makes the next campaign cheaper.";
}

const plural = (b) => (b.perWeek === 1 ? b.resultNoun : b.resultNounPlural);
