/**
 * Budget feasibility — Meta minimum daily budget by objective.
 * Uses live Meta API minimums when available; otherwise research-based USD fallbacks.
 *
 * Conversions (leads/sales): min $20/day allowed, $40/day recommended for best results.
 * Meta minimums vary by: account currency, optimization type (low_freq vs high_freq vs imp).
 */

import { OBJECTIVE_TO_MIN_FIELD } from "@/services/meta";

/** USD fallbacks (cents) when Meta API not available. */
const FALLBACK_MIN_CENTS = {
  min_daily_budget_imp: 100, // $1
  min_daily_budget_high_freq: 500, // $5 (clicks, likes)
  min_daily_budget_low_freq: 2000, // $20 (conversions) — $40/day recommended
  min_daily_budget_video_views: 500,
};

/** Recommended daily budget (cents) for conversion campaigns — Meta optimizes better at this level. */
const RECOMMENDED_LOW_FREQ_CENTS = 4000; // $40/day

/**
 * Fat-finger ceiling (cents). Meta has no upper limit, but for the small-business
 * persona a daily budget in the thousands is far more often a typo ($2,000 for $200)
 * than intent. We never block on it (a business may genuinely spend big), only warn.
 */
const FAT_FINGER_CENTS = 200000; // $2,000/day

const CONVERSION_OBJECTIVES = ["OUTCOME_LEADS", "OUTCOME_SALES"];

/**
 * @param {object} draft - { budget_total_cents, objective }
 * @param {object|null} [metaMinimums] - From getMinimumBudgets(); null = use fallbacks
 */
export function budgetFeasibility(draft, metaMinimums = null) {
  const budget = draft?.budget_total_cents;
  const objective = draft?.objective || "OUTCOME_TRAFFIC";
  const field = OBJECTIVE_TO_MIN_FIELD[objective] ?? "min_daily_budget_high_freq";

  // For conversions: allow $20/day min; recommend $40. Meta API may return higher — we use our floor.
  const minCents =
    metaMinimums?.[field] != null && field !== "min_daily_budget_low_freq"
      ? Number(metaMinimums[field])
      : FALLBACK_MIN_CENTS[field] ?? FALLBACK_MIN_CENTS.min_daily_budget_high_freq;

  if (!budget || budget < minCents) {
    const minDollars = (minCents / 100).toFixed(0);
    const currency = metaMinimums?.currency || "USD";
    return {
      pass: false,
      error: `Budget too low for ${objective}. Meta requires at least ${currency} ${minDollars}/day.`,
      suggestion: `Increase budget to ${currency} ${minDollars}/day or more.`,
    };
  }

  // Fat-finger ceiling. Warn (never block) so an obvious typo like $2,000 for $200
  // gets a second look on the ApprovalCard before real money moves.
  if (budget >= FAT_FINGER_CENTS) {
    return {
      pass: true,
      warning: `This sets spend to $${(budget / 100).toLocaleString("en-US")}/day. Please confirm that's intentional and not a typo. A daily budget this size adds up fast. If it's right, go ahead and launch.`,
    };
  }

  // Advisory: conversions work better at $40/day
  if (CONVERSION_OBJECTIVES.includes(objective) && budget < RECOMMENDED_LOW_FREQ_CENTS) {
    return {
      pass: true,
      warning: `$${(budget / 100).toFixed(0)}/day is acceptable, but Meta recommends ~$40/day for conversion campaigns to gather enough data for optimization. Consider increasing if results are slow.`,
    };
  }

  return { pass: true };
}
