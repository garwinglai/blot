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

export const PLAYBOOK_META = {
  summary: "Whether a daily budget is big enough to actually work. Meta needs roughly 50 conversions a week before it stops guessing, so a budget set too low never gets past that stage and most of it goes to waste.",
  usedFor: "When Blot writes a campaign plan it checks the budget against this and says so if it looks too thin. It only ever suggests. It never blocks, and the final call is the user's.",
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",
  sources: [
    { name: "Meta Business Help Center", url: "https://www.facebook.com/business/help/112167992830700", accessed: "2026-01-15" },
    { name: "Meta (Learning Limited)", url: "https://www.facebook.com/business/help/269269737396981", accessed: "2026-01-15" },
    { name: "No Best Practices", url: "https://nobestpractices.co/2024/07/28/am-i-spending-enough-on-meta-ads/", accessed: "2025-12-15" },
    { name: "Cropink", url: "https://cropink.com/minimum-budget-for-facebook-ads", accessed: "2026-01-15" },
    { name: "Jon Loomer", url: "https://pubcast.jonloomer.com/when-your-budget-is-just-too-small/", accessed: "2025-12-15" },
  ],
  valuesToVerify: ["MIN_DAILY_BY_OBJECTIVE", "RECOMMENDED_DAILY_BY_OBJECTIVE", "MIN_TOTAL_BY_OBJECTIVE"],
};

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
export const MIN_DAILY_BY_OBJECTIVE = {
  OUTCOME_LEADS: 2000,     // $20 — conversions (account min varies)
  OUTCOME_SALES: 2000,     // $20 — conversions (account min varies)
  OUTCOME_TRAFFIC: 500,    // $5 — clicks (min_daily_budget_high_freq)
  OUTCOME_ENGAGEMENT: 500,
  OUTCOME_AWARENESS: 500,
};

/**
 * Practical recommended starting budgets — a middle ground, not the 50-event minimum.
 * The CPA-based 50-event/week threshold lives in OBJECTIVE_BUDGET_KNOWLEDGE.minDailyCentsForLearning.
 * No Best Practices: $10-50/day is problem range; $100-300 for creative testing.
 */
export const RECOMMENDED_DAILY_BY_OBJECTIVE = {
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
 * Business-model-aware: product/mixed messaging frames Learning Limited positively.
 * Never block; user decides based on their budget and business.
 *
 * @param {Object} params
 * @param {number} params.budgetCents - Budget in cents
 * @param {"daily"|"total"} [params.budgetPeriod] - Daily or total (lifetime); defaults to "daily"
 * @param {MetaObjective} [params.objective] - Meta objective; defaults to OUTCOME_LEADS
 * @param {string} [params.businessModel] - "product"|"service"|"mixed"|"saas"|"creator"|"nonprofit"
 * @returns {{ adequate: boolean, recommendedCents: number, message: string | null, canProceed: true }}
 */
export function getBudgetAdequacySuggestion({
  budgetCents,
  budgetPeriod = "daily",
  objective = "OUTCOME_LEADS",
  businessModel = null,
}) {
  const canProceed = true; // User has final say; educate, never block
  if (!budgetCents || budgetCents <= 0) {
    const def = budgetPeriod === "total" ? 50000 : 10000;
    return { adequate: false, recommendedCents: def, message: null, canProceed };
  }

  if (budgetPeriod === "total") {
    return getTotalBudgetSuggestion(budgetCents, objective, canProceed, businessModel);
  }
  return getDailyBudgetSuggestion(budgetCents, objective, canProceed, businessModel);
}

function getDailyBudgetSuggestion(budgetCents, objective, canProceed, businessModel) {
  const isProductBusiness = businessModel === "product" || businessModel === "mixed";
  const minCents = MIN_DAILY_BY_OBJECTIVE[objective] ?? MIN_DAILY_BY_OBJECTIVE.OUTCOME_LEADS;
  const recommendedCents =
    RECOMMENDED_DAILY_BY_OBJECTIVE[objective] ?? RECOMMENDED_DAILY_BY_OBJECTIVE.OUTCOME_LEADS;
  const budgetDollars = (budgetCents / 100).toFixed(0);
  const recommendedDollars = (recommendedCents / 100).toFixed(0);

  if (budgetCents < minCents) {
    const minDollars = (minCents / 100).toFixed(0);
    const message = isProductBusiness
      ? `$${budgetDollars}/day is below Meta's minimum for conversions ($${minDollars}/day).\n\n`
        + `Your ads will start slower at this budget, but Sales is still the right objective — Meta learns who buys, not just who clicks.\n\n`
        + `We recommend **$${recommendedDollars}/day** for faster learning. You can start with $${budgetDollars}/day and scale up after you see initial results.`
      : `$${budgetDollars}/day is below Meta's minimum for conversions ($${minDollars}/day).\n\n`
        + `Meta needs about 50 results per week to optimize your ads. At this budget, your ads will likely stay in "Learning limited" and performance will be inconsistent.\n\n`
        + `We recommend **$${recommendedDollars}/day** for reliable results. You can still proceed with $${budgetDollars}/day — we'll run a test, but expect limited data.`;
    return { adequate: false, recommendedCents, message, canProceed };
  }
  if (budgetCents < recommendedCents) {
    const message = isProductBusiness
      ? `$${budgetDollars}/day is in the lower range for conversions.\n\n`
        + `Meta will take longer to learn who your best customers are, but Sales is still the right objective — it finds buyers, not clickers.\n\n`
        + `We recommend **$${recommendedDollars}/day** for faster, more reliable results. You can start here and scale up once you see traction.`
      : `$${budgetDollars}/day is in the lower range for conversions.\n\n`
        + `Meta needs about 50 results per week to learn who your best customers are. At $${budgetDollars}/day, it may take longer to get meaningful data.\n\n`
        + `We recommend **$${recommendedDollars}/day** for faster, more reliable results. You can still proceed with $${budgetDollars}/day — we'll make it work.`;
    return { adequate: false, recommendedCents, message, canProceed };
  }
  return { adequate: true, recommendedCents, message: null, canProceed };
}

function getTotalBudgetSuggestion(budgetCents, objective, canProceed, businessModel) {
  const isProductBusiness = businessModel === "product" || businessModel === "mixed";
  const minCents = MIN_TOTAL_BY_OBJECTIVE[objective] ?? MIN_TOTAL_BY_OBJECTIVE.OUTCOME_LEADS;
  const recommendedCents =
    RECOMMENDED_TOTAL_BY_OBJECTIVE[objective] ?? RECOMMENDED_TOTAL_BY_OBJECTIVE.OUTCOME_LEADS;
  const budgetDollars = (budgetCents / 100).toFixed(0);
  const recommendedDollars = (recommendedCents / 100).toFixed(0);
  const minDollars = (minCents / 100).toFixed(0);

  if (budgetCents < minCents) {
    const message = isProductBusiness
      ? `$${budgetDollars} total is below what Meta needs for full optimization.\n\n`
        + `Your campaign will start slower, but Sales is still the right objective — it finds buyers, not clickers.\n\n`
        + `We recommend **$${recommendedDollars}+ total** for a 7-day campaign. You can start with $${budgetDollars} and scale up after initial results.`
      : `$${budgetDollars} total is below what Meta needs for conversions.\n\n`
        + `Meta needs about 50 results within a 7-day window to optimize your ads. For leads or sales, that typically means at least $${minDollars} total.\n\n`
        + `We recommend **$${recommendedDollars}+ total** for a 7-day campaign. You can still proceed with $${budgetDollars} — we'll run a test, but the algorithm may stay in learning mode.`;
    return { adequate: false, recommendedCents, message, canProceed };
  }
  if (budgetCents < recommendedCents) {
    const message = isProductBusiness
      ? `$${budgetDollars} total is in the lower range.\n\n`
        + `Sales is still the right objective — Meta will learn who buys your products, just at a slower pace.\n\n`
        + `We recommend **$${recommendedDollars}+ total** for faster results. You can start here and increase later.`
      : `$${budgetDollars} total is in the lower range.\n\n`
        + `Meta needs about 50 results within a 7-day window to learn effectively. We recommend **$${recommendedDollars}+ total** for a 7-day campaign.\n\n`
        + `You can still proceed with $${budgetDollars} — we'll make it work.`;
    return { adequate: false, recommendedCents, message, canProceed };
  }
  return { adequate: true, recommendedCents, message: null, canProceed };
}
