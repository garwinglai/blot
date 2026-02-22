/**
 * Budget adequacy playbook — research-backed (eComm focus).
 * Surfaces suggestions to educate users; never blocks. User makes the final
 * decision based on their budget and business.
 *
 * SOURCES (do not make up thresholds):
 *
 * DAILY BUDGET
 *
 * Meta Business Help (official):
 * - "Ad sets exit the learning phase... after about 50 results in the week after
 *   the ad set's last significant edit." — 7-day window, not cumulative.
 * - "Learning limited" when unlikely to get ~50 optimization events in the week.
 *   Causes: "low budget." Fix: "Raise your budget."
 * - "Use realistic budgets. Set a budget large enough to get enough total results."
 *
 * Meta / Cropink (2025–2026):
 * - Formula: (Expected CPA × 50) ÷ 7 = minimum daily budget per ad set.
 * - E.g. $35 CPA → $250/week → ~$36/day minimum for one ad set.
 *
 * No Best Practices (media buyer, July 2024):
 * - "$10-$50 a day" = "the biggest issue I see with many brands."
 * - "$10-15/day micro campaigns... You can't do that anymore."
 *
 * TOTAL / LIFETIME BUDGET
 *
 * Meta: Same 50-events-in-7-days rule. Running longer does NOT compensate—the
 * 50 events must occur within a single 7-day window. (Converting Digital, Benly,
 * Jon Loomer.)
 *
 * Formula for total budget (7-day campaign): Total ≥ 50 × cost per optimization
 * event. (Cropink, Converting Digital, Tailored Edge Marketing.)
 * - Conversions/Leads: CPA typically $10–50. Min total for 7 days ≈ $500–$2,500.
 * - Traffic: CPC ~$0.70–$1.01. 50 clicks ≈ $35–$50. Min total ≈ $50.
 *
 * Jon Loomer / industry: "$20 total... doesn't give Facebook's algorithm enough
 * room to learn or achieve meaningful results." $20 total = 1 conversion max at
 * typical CPA; won't hit 50 events. (When Your Budget Is Just Too Small.)
 *
 * @see https://www.facebook.com/business/help/112167992830700
 * @see https://www.facebook.com/business/help/269269737396981
 * @see https://nobestpractices.co/2024/07/28/am-i-spending-enough-on-meta-ads/
 * @see https://cropink.com/minimum-budget-for-facebook-ads
 * @see https://convertingdigital.com/en/optimization-events-in-meta-ads-how-many-are-necessary-for-exiting-the-learning-phase-and-what-is-the-trade-off/
 * @see https://pubcast.jonloomer.com/when-your-budget-is-just-too-small/
 */

/** @typedef {"OUTCOME_LEADS"|"OUTCOME_SALES"|"OUTCOME_TRAFFIC"|"OUTCOME_ENGAGEMENT"|"OUTCOME_AWARENESS"} MetaObjective */

/**
 * Re-export for Blot: when budget + objective don't align, surface this knowledge.
 * Use with objectivePlacementPlaybook.recommendObjective.
 */
export { OBJECTIVE_BUDGET_KNOWLEDGE } from "./objectivePlacementPlaybook";

/**
 * Meta's technical minimums vary by account (see minimum-budget API).
 * Industry/common: conversions ~$20/day; traffic/clicks lower.
 */
const MIN_DAILY_BY_OBJECTIVE = {
  OUTCOME_LEADS: 2000,     // $20 — conversions (account min varies)
  OUTCOME_SALES: 2000,     // $20 — conversions (account min varies)
  OUTCOME_TRAFFIC: 500,    // $5 — clicks (min_daily_budget_high_freq)
  OUTCOME_ENGAGEMENT: 500,
  OUTCOME_AWARENESS: 500,
};

/**
 * Recommended for 50 events/week and reliable testing.
 * No Best Practices: $10-50/day is problem range; $100-300 for creative testing.
 */
const RECOMMENDED_DAILY_BY_OBJECTIVE = {
  OUTCOME_LEADS: 10000,    // $100 — 50 events/week at typical lead CPA
  OUTCOME_SALES: 10000,    // $100 — 50 events/week at typical conversion CPA
  OUTCOME_TRAFFIC: 3000,   // $30 — clicks learn faster than conversions
  OUTCOME_ENGAGEMENT: 3000,
  OUTCOME_AWARENESS: 3000,
};

/**
 * Minimum TOTAL budget for a 7-day campaign (cents).
 * Meta: 50 optimization events in 7-day window. Formula: 50 × cost per event.
 * - Conversions/Leads: CPA $10-50 → min ~$500 for 7 days.
 * - Traffic: CPC ~$1 → 50 clicks ≈ $50.
 */
const MIN_TOTAL_BY_OBJECTIVE = {
  OUTCOME_LEADS: 50000,    // $500 — 50 × ~$10 lead CPA
  OUTCOME_SALES: 50000,    // $500 — 50 × ~$10 conversion CPA (conservative)
  OUTCOME_TRAFFIC: 5000,   // $50 — 50 × ~$1 CPC
  OUTCOME_ENGAGEMENT: 5000,
  OUTCOME_AWARENESS: 5000,
};

/**
 * Recommended total for 7-day campaign (cents).
 */
const RECOMMENDED_TOTAL_BY_OBJECTIVE = {
  OUTCOME_LEADS: 100000,   // $1,000
  OUTCOME_SALES: 100000,   // $1,000
  OUTCOME_TRAFFIC: 10000,  // $100
  OUTCOME_ENGAGEMENT: 10000,
  OUTCOME_AWARENESS: 10000,
};

/**
 * Get budget adequacy suggestion when user provides budget.
 * Messages are educational—surface so users can make informed decisions.
 * Never block; user decides based on their budget and business.
 *
 * @param {Object} params
 * @param {number} params.budgetCents - Budget in cents
 * @param {"daily"|"total"} [params.budgetPeriod] - Daily or total (lifetime); defaults to "daily"
 * @param {MetaObjective} [params.objective] - Meta objective; defaults to OUTCOME_LEADS
 * @returns {{ adequate: boolean, recommendedCents: number, message: string | null, canProceed: true }}
 */
export function getBudgetAdequacySuggestion({
  budgetCents,
  budgetPeriod = "daily",
  objective = "OUTCOME_LEADS",
}) {
  const canProceed = true; // User has final say; educate, never block
  if (!budgetCents || budgetCents <= 0) {
    const def = budgetPeriod === "total" ? 50000 : 10000;
    return { adequate: false, recommendedCents: def, message: null, canProceed };
  }

  if (budgetPeriod === "total") {
    return getTotalBudgetSuggestion(budgetCents, objective, canProceed);
  }
  return getDailyBudgetSuggestion(budgetCents, objective, canProceed);
}

function getDailyBudgetSuggestion(budgetCents, objective, canProceed) {
  const minCents = MIN_DAILY_BY_OBJECTIVE[objective] ?? MIN_DAILY_BY_OBJECTIVE.OUTCOME_LEADS;
  const recommendedCents =
    RECOMMENDED_DAILY_BY_OBJECTIVE[objective] ?? RECOMMENDED_DAILY_BY_OBJECTIVE.OUTCOME_LEADS;
  const budgetDollars = (budgetCents / 100).toFixed(0);
  const recommendedDollars = (recommendedCents / 100).toFixed(0);

  if (budgetCents < minCents) {
    const minDollars = (minCents / 100).toFixed(0);
    const message =
      `At $${budgetDollars}/day you're below Meta's typical minimum for conversions ($${minDollars}/day). ` +
      `Ad sets may show "Learning limited"—Meta needs ~50 events within each 7-day window; running longer won't compensate. We recommend $${recommendedDollars}/day or higher to meet industry standards. If you'd like to move forward with $${budgetDollars}/day, we can run a test, but results may be affected.`;
    return { adequate: false, recommendedCents, message, canProceed };
  }
  if (budgetCents < recommendedCents) {
    const message =
      `At $${budgetDollars}/day you're in the lower range for eComm conversions. Meta needs ~50 optimization events within each 7-day window to exit the learning phase—running longer at $${budgetDollars}/day won't fix that; each week still won't hit 50. We recommend $${recommendedDollars}+/day to meet industry standards. If you'd like to move forward with $${budgetDollars}/day, we can test, but results may be affected.`;
    return { adequate: false, recommendedCents, message, canProceed };
  }
  return { adequate: true, recommendedCents, message: null, canProceed };
}

function getTotalBudgetSuggestion(budgetCents, objective, canProceed) {
  const minCents = MIN_TOTAL_BY_OBJECTIVE[objective] ?? MIN_TOTAL_BY_OBJECTIVE.OUTCOME_LEADS;
  const recommendedCents =
    RECOMMENDED_TOTAL_BY_OBJECTIVE[objective] ?? RECOMMENDED_TOTAL_BY_OBJECTIVE.OUTCOME_LEADS;
  const budgetDollars = (budgetCents / 100).toFixed(0);
  const recommendedDollars = (recommendedCents / 100).toFixed(0);
  const minDollars = (minCents / 100).toFixed(0);

  if (budgetCents < minCents) {
    const message =
      `At $${budgetDollars} total, your budget is below what Meta typically needs for conversions. Meta requires ~50 optimization events within a 7-day window to exit the learning phase—running longer won't compensate. For leads/sales, we recommend at least $${minDollars} total for a 7-day campaign; $${recommendedDollars}+ is better for reliable results. If you'd like to proceed with $${budgetDollars} total, we can run a test, but the algorithm may stay in learning and results may be affected.`;
    return { adequate: false, recommendedCents, message, canProceed };
  }
  if (budgetCents < recommendedCents) {
    const message =
      `At $${budgetDollars} total you're in the lower range. Meta needs ~50 optimization events within a 7-day window. We recommend $${recommendedDollars}+ total for a 7-day campaign to meet industry standards. If you'd like to proceed with $${budgetDollars} total, we can test, but results may be affected.`;
    return { adequate: false, recommendedCents, message, canProceed };
  }
  return { adequate: true, recommendedCents, message: null, canProceed };
}
