/**
 * Ads per ad set — how many distinct creative ads to produce for one ad set.
 *
 * Driven by TWO ceilings; take the tighter of the two:
 *
 *   1. Budget ceiling (byBudget):
 *      Each ad needs ~$5–15/day of effective spend to be fairly tested during
 *      learning. Tiered lookup table. OPINION per-tier integers (agency
 *      convention), FACT that smaller ad-set spend = fewer ads.
 *
 *   2. Signal ceiling (bySignal):
 *      Each ad needs ~50 conversions over ~30 days to be evaluable. At high
 *      target CPAs, even a large budget produces too few conversions to
 *      spread across many ads — starving each ad's signal. Formula:
 *          monthlyConversions = (dailySpend × 30) / targetCpa
 *          bySignal = floor(monthlyConversions / 50)
 *
 * Minimum: 2 ads — a HARD VALIDITY floor, not an opinion. You cannot A/B test
 * with one ad (there's nothing to compare), so 2 is the least a real test can
 * be. Above the floor the count is decided by the economics here (budget + the
 * AOV-derived target CPA). Meta's "~3+ for creative diversity" is guidance the
 * count naturally leans toward when budget + signal support it, NOT a forced
 * minimum — a thin budget or scarce-conversion product correctly tests 2.
 *
 * Maximum: 30 ads (our table cap). Meta's hard cap per ad set is 50; the
 * 20-ad headroom reserves capacity for Phase 9 winner-variant generation
 * without hitting the ceiling mid-campaign.
 *
 * Pure function. No I/O. No external calls.
 */

const MIN_ADS = 2;
const WEEKLY_EVENT_TARGET_PER_AD = 50;  // ~50 conversions per ad per month
const MONTH_DAYS = 30;

/**
 * Budget ceiling — picked to ensure each ad gets ~$5–15/day effective spend.
 * Integers chosen at the top of each published agency range for Andromeda
 * diversity rewards, except the top tier which caps at 30 for headroom.
 */
function byBudgetCeiling(dailyAdSetSpendCents) {
  if (dailyAdSetSpendCents < 2500)   return 3;   // <$25/day
  if (dailyAdSetSpendCents < 5000)   return 5;   // $25–50
  if (dailyAdSetSpendCents < 10000)  return 10;  // $50–100
  if (dailyAdSetSpendCents < 25000)  return 15;  // $100–250
  if (dailyAdSetSpendCents < 50000)  return 25;  // $250–500
  return 30;                                     // $500+
}

/**
 * Signal ceiling — how many ads can realistically be evaluated given the
 * conversion density implied by (spend ÷ targetCpa).
 */
function bySignalCeiling(dailyAdSetSpendCents, targetCpaCents) {
  if (!Number.isFinite(targetCpaCents) || targetCpaCents <= 0) return Infinity;
  const monthlyConversions = (dailyAdSetSpendCents * MONTH_DAYS) / targetCpaCents;
  return Math.floor(monthlyConversions / WEEKLY_EVENT_TARGET_PER_AD);
}

/**
 * @param {Object} params
 * @param {number} params.dailyAdSetSpendCents — integer cents per day on this ad set
 * @param {number} params.targetCpaCents — target CPA for this campaign/product
 * @returns {number} integer in [2, 30]; 2 is the hard validity floor even when signal would suggest 0-1
 */
export function computeAdsPerAdSet({ dailyAdSetSpendCents, targetCpaCents }) {
  const spend = Number(dailyAdSetSpendCents);
  const cpa = Number(targetCpaCents);

  if (!Number.isFinite(spend) || spend <= 0) return MIN_ADS;

  const byBudget = byBudgetCeiling(spend);
  const bySignal = bySignalCeiling(spend, cpa);

  // Take the tighter constraint, then enforce the floor.
  return Math.max(MIN_ADS, Math.min(byBudget, Math.max(MIN_ADS, bySignal)));
}
