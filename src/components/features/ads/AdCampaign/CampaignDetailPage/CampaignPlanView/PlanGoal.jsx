"use client";

import { useMoney } from "@/contexts/CurrencyContext";
import { readPlanGoal } from "@/lib/ads/plan/readPlanGoal";
import { readPlanBudget } from "@/lib/ads/plan/readPlanBudget";
import { readTestReach } from "@/lib/ads/plan/readTestReach";
import ReportSection from "./ReportSection";
import { T_LEAD, T_SUB } from "./planType";

/**
 * What Blot is trying to do with this money, and what it is aiming at.
 *
 * ⚠️ THE GOAL IS THE OWNER'S OBJECTIVE, NOT A COST PER RESULT. This section used to open on
 * break-even and profit per sale — the right question for deciding whether to fund a campaign,
 * and the wrong one for a page whose job is to say what Blot is going to do. Owner's rule,
 * 2026-09-23: if they want sales, the goal is as many sales as this budget can buy, and the
 * cost per result is the yardstick underneath it rather than the headline.
 *
 * ⚠️ IT LEADS WITH THE INDUSTRY NUMBER BECAUSE THAT IS WHERE THE TARGET CAME FROM. On a first
 * campaign there is no account history, so the aim rests on a category benchmark. Saying so
 * first makes the target checkable instead of arbitrary, and sets up the one thing that
 * replaces it: this account's own numbers, once there are some.
 */
export default function PlanGoal({ planData, angleCount = 0 }) {
  const { money } = useMoney();
  const goal = readPlanGoal(planData);
  const budget = readPlanBudget(planData);
  if (!goal || !budget) return null;

  const reach = readTestReach(planData);
  const sides = reach?.sides || angleCount;
  const sideNoun = reach?.side || "angle";
  const perWeekNoun = budget.perWeek === 1 ? goal.resultNoun : goal.resultNounPlural;

  return (
    <ReportSection heading="Goal">
      <p className={`max-w-[62ch] ${T_LEAD}`}>
        Bring in as many <strong className="font-semibold">{goal.resultNounPlural}</strong> as{" "}
        {money(budget.dailyCents)} a day can buy.
      </p>
      <p className={`mt-3 max-w-[62ch] ${T_LEAD}`}>
        The industry generally sees about <strong className="font-semibold">{money(goal.goalCostCents)}</strong> for
        one {goal.resultNoun}, so at this budget I am aiming for about{" "}
        <strong className="font-semibold tabular-nums">{budget.perWeek} {perWeekNoun} a week</strong>.
      </p>
      {sides > 1 && (
        <p className={`mt-3 max-w-[62ch] ${T_LEAD}`}>
          To get there I will test {sides} {sideNoun}s against each other on the same budget, and put the
          money behind whichever brings {goal.resultNounPlural} cheaper.
        </p>
      )}
      {/* Where the target came from, and the one thing that replaces it. Blot's own sentence. */}
      {goalBasis(planData) && <p className={`mt-4 max-w-[72ch] ${T_SUB}`}>{goalBasis(planData)}</p>}
    </ReportSection>
  );
}

const goalBasis = (planData) =>
  (typeof planData?.commitment?.goal_cost_why === "string" ? planData.commitment.goal_cost_why : null);
