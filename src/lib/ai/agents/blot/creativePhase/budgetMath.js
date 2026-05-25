/**
 * Budget-aware learning math for the creative phase.
 *
 * Meta's learning phase exits after ~50 conversion events per ad. Below that
 * threshold, the algorithm hasn't seen enough data to optimize and CPA
 * estimates are noisy. We use this to honestly tell users what their budget
 * supports — not as a hard cap, but as a strategist surfacing tradeoffs.
 *
 * Source: Meta Ads Manager documentation — "About the learning phase"
 *   https://www.facebook.com/business/help/112167992830700
 */

const META_LEARNING_PHASE_EVENTS = 50;

/**
 * Compute learning-phase timeline for a proposed ad structure.
 *
 * @param {Object} input
 * @param {number} input.ad_count            — proposed number of ads
 * @param {number} input.daily_budget_cents  — total daily spend
 * @param {number} input.target_cpa_cents    — expected cost per conversion
 * @returns {{
 *   days_per_ad: number|null,
 *   total_days: number|null,
 *   status: "supports"|"slow"|"too_slow"|"unknown",
 *   max_ads_for_30d: number|null,
 *   message: string,
 * }}
 */
export function computeLearningTimeline({ ad_count, daily_budget_cents, target_cpa_cents }) {
  if (!ad_count || ad_count < 1 || !daily_budget_cents || !target_cpa_cents) {
    return {
      days_per_ad: null,
      total_days: null,
      status: "unknown",
      max_ads_for_30d: null,
      message: "Insufficient data to project learning timeline.",
    };
  }

  const spendPerAdDaily = daily_budget_cents / ad_count;
  const conversionsPerAdDaily = spendPerAdDaily / target_cpa_cents;
  const daysPerAd = Math.ceil(META_LEARNING_PHASE_EVENTS / conversionsPerAdDaily);

  const maxAdsFor30d = Math.max(
    1,
    Math.floor(daily_budget_cents / (target_cpa_cents * (META_LEARNING_PHASE_EVENTS / 30))),
  );

  let status;
  if (daysPerAd <= 14) status = "supports";
  else if (daysPerAd <= 30) status = "slow";
  else status = "too_slow";

  return {
    days_per_ad: daysPerAd,
    total_days: daysPerAd,
    status,
    max_ads_for_30d: maxAdsFor30d,
    message: formatMessage({
      ad_count, daysPerAd, status, max_ads_for_30d: maxAdsFor30d,
      daily_budget_cents, target_cpa_cents,
    }),
  };
}

function formatMessage({ ad_count, daysPerAd, status, max_ads_for_30d, daily_budget_cents, target_cpa_cents }) {
  const dailyDollars = (daily_budget_cents / 100).toFixed(0);
  const cpaDollars = (target_cpa_cents / 100).toFixed(0);
  if (status === "supports") {
    return `${ad_count} ads on $${dailyDollars}/day at $${cpaDollars} CPA exit learning in ~${daysPerAd} days each.`;
  }
  if (status === "slow") {
    return `${ad_count} ads on $${dailyDollars}/day will take ~${daysPerAd} days each to exit learning. ${max_ads_for_30d} ads would learn in 30 days.`;
  }
  return `${ad_count} ads on $${dailyDollars}/day is too few conversions per ad — learning takes ~${daysPerAd} days each. Recommend reducing to ${max_ads_for_30d} ads, or raising daily budget.`;
}
