/**
 * A/B (split) test viability — a DECISION, not machinery.
 *
 * Blot already runs a creative test (multiple angle-ads per ad set). A formal
 * split test only helps for STRUCTURAL variables (audience, placement, bid) AND
 * only when the budget can support two non-overlapping cells that each reach a
 * clean read. Splitting a thin budget halves the signal per cell and learns
 * slower, so the honest default is NO split — which is also Meta's current
 * (Andromeda-era) consolidation guidance.
 *
 * This assesses viability from the plan's own economics; it does not create a
 * Meta study (that execution is a later, budget-proven step). Grounds its
 * thresholds in the cited, dated META_GUIDANCE module.
 */

import { calculateMinBudgetForLearning } from "@/lib/ads/business/mathHelpers";
import { META_GUIDANCE, isGuidanceStale } from "./metaGuidance";

/**
 * @param {Object} p
 * @param {number} p.dailyBudgetCents — total campaign daily budget (both cells).
 * @param {number} p.targetCpaCents — expected cost per conversion.
 * @param {number} [p.durationDays] — flight length; defaults to the guidance min.
 * @param {Date}   [p.now] — for staleness note (testable); defaults to today.
 * @returns {{ recommend:boolean, reasonCode:string, reason:string, suggestedVariable?:string, stale:boolean }}
 */
export function assessABTestViability({ dailyBudgetCents, targetCpaCents, durationDays, now } = {}) {
  const { abTest } = META_GUIDANCE;
  const daily = Number(dailyBudgetCents);
  const cpa = Number(targetCpaCents);
  const days = Number(durationDays) > 0 ? Number(durationDays) : abTest.minTestDays;
  const stale = isGuidanceStale(now);

  // No economics to judge on → safe default (no split), don't guess.
  if (!(daily > 0) || !(cpa > 0)) {
    return {
      recommend: false,
      reasonCode: "insufficient_data",
      reason:
        "Running one consolidated campaign, which pools all your signal. There isn't enough budget or cost-per-sale detail here to judge whether a split test could reach a clean read.",
      stale,
    };
  }

  const perCellDaily = daily / 2;
  const minDailyPerCell = calculateMinBudgetForLearning(cpa, abTest.learningEventsPerWeekPerCell);
  const clearsLearning = perCellDaily >= minDailyPerCell;
  const perCellConversions = Math.floor((perCellDaily * days) / cpa);
  const reachesSignificance = perCellConversions >= abTest.minConversionsPerCell;

  if (clearsLearning && reachesSignificance) {
    return {
      recommend: true,
      reasonCode: "viable",
      suggestedVariable: "audience",
      reason:
        `Your budget can support a real split test: each half clears Meta's learning phase and gathers about ${perCellConversions} conversions over ${days} days, enough to call a winner. The highest-value structural test is broad vs interest-based audience. Meta still favors consolidation, so only split if you have a specific structural question worth isolating.`,
      stale,
    };
  }

  const shortfall = clearsLearning
    ? "gather enough conversions to call a clean winner"
    : "clear Meta's learning phase";
  return {
    recommend: false,
    reasonCode: clearsLearning ? "thin_for_significance" : "thin_for_learning",
    reason:
      `A split test would halve this budget into two cells, and at $${Math.round(daily / 100)}/day neither would ${shortfall}. One consolidated campaign pools your signal and learns faster, which is also Meta's current guidance. Raise the budget to make a real A/B test worthwhile.`,
    stale,
  };
}
