/**
 * Safety gates — block or downgrade diagnosis based on campaign state.
 */

const LEARNING_STATUSES = new Set(["LEARNING", "LEARNING_LIMITED"]);
const COLD_START_DAYS = 30;
const COLD_START_CONVERSIONS = 50;
const MIN_IMPRESSIONS = 500;
const MIN_CLICKS = 20;

/**
 * Block all diagnosis if campaign is in learning phase.
 */
export function checkLearningPhase(effectiveStatus) {
  const blocked = effectiveStatus && LEARNING_STATUSES.has(effectiveStatus.toUpperCase());
  return {
    blocked: !!blocked,
    reason: blocked ? `Campaign is in ${effectiveStatus} — hold for learning phase` : null,
  };
}

/**
 * Observe-only mode if campaign is too new for actionable diagnosis.
 */
export function checkColdStart(daysSinceFirstData, totalConversions) {
  const observeOnly =
    (daysSinceFirstData != null && daysSinceFirstData < COLD_START_DAYS) ||
    (totalConversions != null && totalConversions < COLD_START_CONVERSIONS);
  return {
    observeOnly: !!observeOnly,
    reason: observeOnly
      ? `Campaign has ${daysSinceFirstData} days and ${totalConversions} conversions — observe only`
      : null,
  };
}

/**
 * Check if there's enough data for any meaningful diagnosis.
 */
export function checkMinimumData(impressions, clicks) {
  const sufficient =
    (impressions || 0) >= MIN_IMPRESSIONS && (clicks || 0) >= MIN_CLICKS;
  return {
    sufficient,
    reason: sufficient ? null : `Need ${MIN_IMPRESSIONS}+ impressions and ${MIN_CLICKS}+ clicks`,
  };
}
