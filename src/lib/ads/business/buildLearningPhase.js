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

  if (predictions?.projected?.conversions && predictions?.projected?.durationDays) {
    // Use profitability check projections
    projectedEventsPerDay = Math.round(
      (predictions.projected.conversions / predictions.projected.durationDays) * 10
    ) / 10;
  } else if (targetCpaCents && targetCpaCents > 0) {
    // Estimate from budget / CPA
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
