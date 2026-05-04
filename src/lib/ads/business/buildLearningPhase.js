/**
 * Concrete learning phase projections — replaces LLM-generated prose.
 *
 * Meta's learning phase: ~50 optimization events in a 7-day window.
 * This function computes whether the budget can support that, how long
 * it'll take, and what the status is.
 *
 * @see Meta: "Each ad set needs approximately 50 optimization events
 *   within a 7-day period to complete the learning phase."
 */

/**
 * @param {Object} params
 * @param {number} params.dailyBudgetCents - Daily budget in cents
 * @param {number|null} params.targetCpaCents - Break-even CPA in cents
 * @param {number} params.adSetCount - Number of ad sets
 * @param {string} params.optimizationEvent - PURCHASE, ADD_TO_CART, LEAD, etc.
 * @param {number} params.durationDays - Campaign duration
 * @param {Object|null} params.predictions - From computeProfitabilityCheck
 * @returns {{ events_needed: number, events_per_day_needed: number,
 *             projected_events_per_day: number|null, min_daily_spend_cents: number|null,
 *             days_to_exit: number|null, status: string }}
 */
export function buildLearningPhase({
  dailyBudgetCents,
  targetCpaCents,
  adSetCount,
  optimizationEvent,
  durationDays,
  predictions,
}) {
  const eventsNeeded = 50;
  const learningWindowDays = 7;
  const eventsPerDayNeeded = Math.ceil(eventsNeeded / learningWindowDays); // ~8/day

  const safeAdSetCount = Math.max(1, adSetCount || 1);
  const dailyPerSet = Math.round(dailyBudgetCents / safeAdSetCount);

  // Estimate events per day from predictions or CPA
  let projectedEventsPerDay = null;
  let daysToExit = null;
  let minDailySpendCents = null;

  // Source of truth: predictions from computeProfitabilityCheck (real funnel
  // math). The previous accessor `predictions.projected.conversions` was wrong
  // — that path doesn't exist on the predictions shape — so this branch never
  // fired and execution always fell through to the break-even fallback below,
  // producing optimistic projections that contradicted the alert/structure
  // sections. Fixed accessor reads `predictions.projectedConversions` (top
  // level) and derives durationDays from totalSpendCents / dailyBudgetCents.
  if (
    predictions?.projectedConversions != null
    && predictions?.totalSpendCents
    && dailyBudgetCents > 0
  ) {
    const durationFromPredictions = predictions.totalSpendCents / dailyBudgetCents;
    if (durationFromPredictions > 0) {
      projectedEventsPerDay =
        Math.round((predictions.projectedConversions / durationFromPredictions) * 10) / 10;
    }
  } else if (targetCpaCents && targetCpaCents > 0) {
    // Fallback only when predictions aren't available (e.g. plan inputs too
    // sparse for funnel math). Uses break-even CPA, so projection is
    // optimistic; downstream callers should treat this as a soft estimate.
    const effectiveCpa = getEffectiveCpa(targetCpaCents, optimizationEvent);
    if (effectiveCpa > 0) {
      projectedEventsPerDay = Math.round((dailyPerSet / effectiveCpa) * 10) / 10;
    }
  }

  if (projectedEventsPerDay && projectedEventsPerDay > 0) {
    daysToExit = Math.ceil(eventsNeeded / projectedEventsPerDay);
    // Cap at duration
    if (daysToExit > durationDays) daysToExit = durationDays;
  }

  // Min daily spend = CPA x events_per_day_needed
  if (targetCpaCents && targetCpaCents > 0) {
    const effectiveCpa = getEffectiveCpa(targetCpaCents, optimizationEvent);
    minDailySpendCents = effectiveCpa * eventsPerDayNeeded;
  }

  // Status assessment
  const status = assessStatus(projectedEventsPerDay, eventsPerDayNeeded, daysToExit, durationDays);

  return {
    events_needed: eventsNeeded,
    events_per_day_needed: eventsPerDayNeeded,
    projected_events_per_day: projectedEventsPerDay,
    min_daily_spend_cents: minDailySpendCents,
    days_to_exit: daysToExit,
    status,
  };
}

/**
 * For non-purchase events, discount CPA to reflect cheaper event costs.
 */
function getEffectiveCpa(targetCpaCents, event) {
  if (event === "ADD_TO_CART" || event === "INITIATE_CHECKOUT") {
    return Math.round(targetCpaCents * 0.25); // ~4x cheaper than purchase
  }
  if (event === "LINK_CLICK") {
    return Math.round(targetCpaCents * 0.05); // clicks are much cheaper
  }
  if (event === "LEAD") {
    return targetCpaCents; // lead CPA ~= target
  }
  return targetCpaCents; // PURCHASE
}

function assessStatus(projected, needed, daysToExit, durationDays) {
  if (!projected || projected <= 0) return "unknown";
  if (projected >= needed * 1.5) return "on_track";
  if (projected >= needed) return "on_track";
  if (projected >= needed * 0.6) return "tight";
  return "at_risk";
}
