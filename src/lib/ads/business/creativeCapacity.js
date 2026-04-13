/**
 * Creative capacity computation — how many creatives a budget can support.
 *
 * Uses Meta's learning phase math: each creative needs enough spend to
 * generate statistically meaningful signal before you can judge it.
 *
 * Rule of thumb: min spend per creative = targetCPA x 2.5 for conversion
 * events (PURCHASE, LEAD). Cheaper events (ADD_TO_CART) use a 0.7x
 * discount since they're ~3-4x more frequent.
 *
 * Per-ad-set creative caps from Meta research (3-5 sweet spot):
 *   <$30/day → 4 max    $30-75/day → 5 max
 *   $75-150/day → 6 max   $150+/day → 8 max
 *
 * Floor of 2 creatives always — you need at least 2 to test anything.
 *
 * @see Meta Business Help Center: "Having too many ads in an ad set can
 *   hurt performance because... fewer ads means each one gets more budget."
 */

/**
 * @param {Object} params
 * @param {number} params.dailyBudgetCents - Total daily budget in cents
 * @param {number|null} params.targetCpaCents - Break-even CPA in cents (null if margin unknown)
 * @param {number} params.adSetCount - Number of ad sets
 * @param {string} params.optimizationEvent - PURCHASE, ADD_TO_CART, LEAD, LINK_CLICK, etc.
 * @param {number} params.durationDays - Campaign duration
 * @returns {{ total_creatives: number, suggested_angles: number, variants_per_angle: number,
 *             spend_per_creative_daily_cents: number, days_to_evaluate: number,
 *             spend_per_creative_total_cents: number, confidence: string }}
 */
export function computeCreativeCapacity({
  dailyBudgetCents,
  targetCpaCents,
  adSetCount,
  optimizationEvent,
  durationDays,
}) {
  const safeAdSetCount = Math.max(1, adSetCount || 1);
  const effectiveDailyPerSet = Math.round(dailyBudgetCents / safeAdSetCount);

  const minSpend = getMinSpendPerCreative(targetCpaCents, optimizationEvent);
  const evalDays = Math.min(7, durationDays);
  const budgetPerCreativeWindow = effectiveDailyPerSet * evalDays;

  let maxCreatives = minSpend > 0
    ? Math.floor(budgetPerCreativeWindow / minSpend)
    : getCapFromBudgetOnly(effectiveDailyPerSet);

  // Per-ad-set cap aligned with Meta research
  const perAdSetCap =
    effectiveDailyPerSet >= 15000 ? 8 :
    effectiveDailyPerSet >= 7500 ? 6 :
    effectiveDailyPerSet >= 3000 ? 5 : 4;

  maxCreatives = Math.max(2, Math.min(maxCreatives, perAdSetCap));

  const variantsPerAngle = maxCreatives >= 6 ? 2 : 1;
  const suggestedAngles = Math.max(2, Math.floor(maxCreatives / variantsPerAngle));

  const spendPerCreativeDaily = Math.round(effectiveDailyPerSet / maxCreatives);

  return {
    total_creatives: maxCreatives,
    suggested_angles: suggestedAngles,
    variants_per_angle: variantsPerAngle,
    spend_per_creative_daily_cents: spendPerCreativeDaily,
    days_to_evaluate: evalDays,
    spend_per_creative_total_cents: spendPerCreativeDaily * evalDays,
    confidence: categorize(effectiveDailyPerSet, maxCreatives, minSpend),
  };
}

/**
 * Min spend to evaluate one creative with statistical confidence.
 * Returns 0 when targetCpaCents is null (margin unknown) — caller
 * falls back to budget-only cap.
 */
function getMinSpendPerCreative(targetCpaCents, event) {
  if (!targetCpaCents || targetCpaCents <= 0) return 0;

  // ADD_TO_CART / INITIATE_CHECKOUT events are ~3-4x cheaper than PURCHASE
  if (event === "ADD_TO_CART" || event === "INITIATE_CHECKOUT") {
    return Math.round(targetCpaCents * 0.7 * 2.5);
  }
  // LINK_CLICK needs ~50 clicks for signal
  if (event === "LINK_CLICK") {
    return Math.round(targetCpaCents * 0.1 * 50);
  }
  // PURCHASE, LEAD — 2.5x CPA
  return Math.round(targetCpaCents * 2.5);
}

/**
 * When no CPA data exists, use a conservative budget-only heuristic.
 * $10/day per creative as a rough floor for meaningful delivery.
 */
function getCapFromBudgetOnly(dailyCentsPerSet) {
  const perCreativeMin = 1000; // $10/day minimum per creative
  return Math.max(2, Math.floor(dailyCentsPerSet / perCreativeMin));
}

function categorize(dailyPerSet, creatives, minSpend) {
  if (minSpend <= 0) return "estimated";
  const ratio = (dailyPerSet * 7) / (minSpend * creatives);
  if (ratio >= 2.0) return "high";
  if (ratio >= 1.2) return "moderate";
  return "tight";
}
