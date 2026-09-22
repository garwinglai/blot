/**
 * What this campaign will teach you, what each answer costs in results, and roughly when
 * the budget gets there.
 *
 * ⚠️ THIS REPLACED A CALENDAR THAT KNEW NOTHING ABOUT THE CAMPAIGN. `buildGamePlan` sets
 * checkpoints at days 1, 3, 7, 14, 21 and duration-1, gated on LENGTH ALONE — so every
 * 30-day plan in the database carries byte-identical checkpoints whatever its budget,
 * cost per result or objective. The page then drew them as a schedule. On live plan
 * 01c06d32 that meant "Kill underperformers, scale winners" on day 14 of a campaign whose
 * own numbers put that call 108 days out.
 *
 * ⚠️ IT IS INVERTED ON PURPOSE, AND THE PRODUCT ALREADY SAID SO. The watch-window rule is
 * "calls come when the data supports them, math never drives dates" — and a calendar does
 * exactly the opposite. So the fixed column here is what an answer TAKES (the floors in
 * resultFloors.js, shared with the analyzer that later grades against them) and the date
 * is derived from the live budget and goal. Change the budget and the dates move, because
 * they are a consequence rather than a promise.
 *
 * ⚠️ A MILESTONE PAST THE WINDOW IS STILL SHOWN, NOT HIDDEN. "Which angle wins: about day
 * 108, past this run" is the single most useful line on a thin plan. Dropping it would
 * restore the old silence, which is what let the page promise a decision instead.
 *
 * Pure.
 */

import { readCommitment } from "@/lib/ads/plan/planCommitment";
import { readTestReach } from "@/lib/ads/plan/readTestReach";
import { readPlanGoal } from "@/lib/ads/plan/readPlanGoal";
import { RESULTS_TO_PRICE_ONE } from "@/lib/ads/business/resultFloors";

const int = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.round(v) : null);
const plural = (n, one) => `${n} ${n === 1 ? one : `${one}s`}`;

export function readPlanMilestones(planData) {
  const c = readCommitment(planData);
  const days = int(planData?.schedule?.duration_days) ?? int(c?.duration_days);
  if (!days) return null;

  /**
   * ⚠️ THE SAME COUNT THE GOAL SECTION DRAWS ITS PROFIT FROM. Computing it here instead
   * made the two disagree on a plan with no commitment: readPlanGoal falls back to the
   * projected cost range and drew a money flow, while this drew no milestones at all.
   * Two readers, one question, one answer.
   */
  const goal = readPlanGoal(planData);
  const noun = goal?.resultNoun || "result";
  const over = int(goal?.expectedResults);

  const rows = [{
    key: "delivering",
    learn: "Your ads are running and results are being recorded",
    takes: "the first day of spend",
    day: 1,
    state: "in_window",
  }];

  // ⚠️ PRICING ONE RESULT AND COMPARING TWO ARE DIFFERENT QUESTIONS WITH DIFFERENT FLOORS,
  // which is why resultFloors names them separately. Quoting the comparison floor for both
  // once told owners a first cost read needed 25 when the analyzer calls it at 10.
  if (over) {
    rows.push({
      key: "cost",
      learn: `What a ${noun} really costs you`,
      takes: plural(RESULTS_TO_PRICE_ONE, noun),
      day: Math.ceil((RESULTS_TO_PRICE_ONE * days) / over),
      state: Math.ceil((RESULTS_TO_PRICE_ONE * days) / over) <= days ? "in_window" : "past_window",
    });
  }

  const reach = readTestReach(planData);
  if (reach) {
    const day = reach.reachesCall
      ? Math.ceil((reach.toCall * reach.durationDays) / reach.perSide)
      : reach.daysToCall;
    rows.push({
      key: "winner",
      learn: `Which ${reach.side} wins`,
      takes: `${reach.toCall} per ${reach.side}`,
      day,
      state: reach.reachesCall ? "in_window" : "past_window",
      lever: reach.fewerSides,
      sides: reach.sides,
      side: reach.side,
    });
  }

  return { durationDays: days, rows };
}
