"use client";

import { useMoney } from "@/contexts/CurrencyContext";
import { readPlanGoal } from "@/lib/ads/plan/readPlanGoal";
import { readPlanBudget } from "@/lib/ads/plan/readPlanBudget";
import { readTestReach } from "@/lib/ads/plan/readTestReach";
import ReportSection from "./ReportSection";
import { T_STATEMENT, T_ROW, T_META } from "./planType";

const TONE = {
  sage: "bg-sage/12 text-sage-deep",
  amber: "bg-amber/15 text-amber-deep",
};

/**
 * What Blot is trying to do with this money, what it is aiming at, and how it will get there.
 *
 * ⚠️ THE BUDGET NOTE USED TO BE A SEPARATE CARD AND IT SAID THE SAME THINGS. Above this section
 * sat a filled, rounded box carrying "$50 a day for 30 days is $1,500", "at about $94.12 a lead
 * that is roughly 15 leads", and a grey paragraph beginning "at about 3.7 leads a week, 30 days
 * brings in roughly 15 leads". Under it, this section then said $94.12 again, and a per-week
 * figure again. Three statements of one fact, in three type sizes, and the two per-week numbers
 * did not even agree. It is one section now: the goal, the arithmetic behind it, and the move.
 *
 * ⚠️ ONE STATEMENT, THEN SUPPORT. The section had three sentences all set at the same size, so
 * nothing led and the block read as a wall. The goal takes T_STATEMENT; the arithmetic and the
 * method sit under it at row size. No 12px text here at all.
 *
 * ⚠️ IT LEADS WITH THE INDUSTRY NUMBER because that is where the target came from on an account
 * with no history. Saying so makes the target checkable instead of arbitrary.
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

      <p className={`mt-3.5 max-w-[62ch] ${T_ROW}`}>
        The industry sees about <strong className="font-semibold">{money(goal.goalCostCents)}</strong> for one{" "}
        {goal.resultNoun}. At this budget that is about{" "}
        <strong className="font-semibold tabular-nums">{budget.perWeek} {weekNoun} a week</strong>, and{" "}
        <strong className="font-semibold tabular-nums">{budget.expected} {totalNoun}</strong> over the {budget.days} days.
      </p>

      {sides > 1 && (
        <p className={`mt-2.5 max-w-[62ch] ${T_ROW}`}>
          To get there I will test {sides} {sideNoun}s against each other on the same budget, and put the
          money behind whichever brings {goal.resultNounPlural} cheaper.
        </p>
      )}

      {/* The grade and where the number came from, on one line at one size. */}
      <p className={`mt-4 max-w-[74ch] ${T_META}`}>
        <span className={`mr-2 rounded-full px-2 py-0.5 text-[11.5px] font-semibold ${TONE[budget.tone]}`}>
          {budget.label}
        </span>
        {goalBasis(planData)}
      </p>
    </ReportSection>
  );
}

const goalBasis = (planData) =>
  (typeof planData?.commitment?.goal_cost_why === "string" ? planData.commitment.goal_cost_why : null);
