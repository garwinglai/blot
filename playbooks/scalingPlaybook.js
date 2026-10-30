/**
 * Scaling playbook — vertical/horizontal budget scaling rules.
 * Conservative approach: 15-20% increases, wait between changes.
 *
 * Sources:
 * - Marpipe (2025): Meta Ads scaling methodology
 * - Admetrics (2025): Budget scaling best practices
 * - Meta: a budget change may restart learning depending on its size (no % published); the 15-20% step is a buyer habit
 */

export const PLAYBOOK_META = {
  summary: "How to grow a campaign that is working without breaking it. Raise the budget 15 to 20 percent at a time, leave a gap between changes, and pull back if cost per result climbs more than 15 percent.",
  usedFor: "Sets the limits Blot works within when it recommends raising a budget, and helps decide when a campaign has moved out of testing and into scaling.",
  lastReviewed: "2026-03-27",
  nextReviewDue: "2026-06-27",
  sources: [
    { name: "Marpipe", url: "https://marpipe.com/blog/scaling-meta-ads", accessed: "2026-03-27" },
    { name: "Admetrics", url: "https://admetrics.io/blog/scaling-facebook-ads", accessed: "2026-03-27" },
  ],
  valuesToVerify: ["SCALING_RULES"],
};

export const SCALING_RULES = {
  VERTICAL_INCREASE_PCT: 15,     // Default increase: 15%
  MAX_INCREASE_PCT: 20,          // Never increase by more than 20%
  INTERVAL_DAYS: 3,              // Wait at least 3 days between increases
  WAIT_HOURS_AFTER_SCALE: 48,    // Wait 48h before evaluating a scale-up
  HORIZONTAL_STRATEGY: "duplicate_winning_adset",
  CPA_RISE_PAUSE_PCT: 15,       // Pause if CPA rises > 15% after scaling
};

/**
 * Calculate new budget after a vertical scale-up, capped at MAX_INCREASE_PCT.
 * @param {number} currentCents - Current daily budget in cents
 * @param {number} increasePct - Desired increase percentage (default 15)
 * @returns {number} New daily budget in cents
 */
export function calculateScaledBudget(currentCents, increasePct = SCALING_RULES.VERTICAL_INCREASE_PCT) {
  if (!currentCents || currentCents <= 0) return 0;
  const capped = Math.min(increasePct, SCALING_RULES.MAX_INCREASE_PCT);
  return Math.round(currentCents * (1 + capped / 100));
}

/**
 * Check if enough time has passed since the last scale-up.
 * @param {Date|string} lastScaledAt
 * @returns {boolean}
 */
export function canScaleVertically(lastScaledAt) {
  if (!lastScaledAt) return true;
  const last = new Date(lastScaledAt);
  const now = new Date();
  const daysSince = (now - last) / (1000 * 60 * 60 * 24);
  return daysSince >= SCALING_RULES.INTERVAL_DAYS;
}

/**
 * Check if CPA rose too much after a scaling action, suggesting a pause.
 * @param {number} currentCPA - Current CPA in cents
 * @param {number} previousCPA - CPA before scaling in cents
 * @returns {boolean} true = should pause and reduce
 */
export function shouldPauseAfterCPARise(currentCPA, previousCPA) {
  if (!previousCPA || previousCPA <= 0 || !currentCPA) return false;
  const risePct = ((currentCPA - previousCPA) / previousCPA) * 100;
  return risePct > SCALING_RULES.CPA_RISE_PAUSE_PCT;
}
