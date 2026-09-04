/**
 * Budget feasibility — Meta minimum daily budget by objective.
 * Uses live Meta API minimums when available; otherwise research-based USD fallbacks.
 *
 * Conversions (leads/sales): min $20/day allowed, $40/day recommended for best results.
 * Meta minimums vary by: account currency, optimization type (low_freq vs high_freq vs imp).
 */

import { OBJECTIVE_TO_MIN_FIELD } from "@/services/meta";
import { formatMoney } from "@/lib/utils/money";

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
  const currency = metaMinimums?.currency || "USD";
  const money = (c, precision = "whole") => formatMoney(c, currency, { precision });

  // ⚠️ THE USD FALLBACKS ARE ONLY VALID FOR A USD ACCOUNT. Meta's real minimums
  // vary by account currency, so on a EUR account the $20 floor below is a
  // guess wearing a euro sign. When Meta told us the real number, use it —
  // including for conversions, where we otherwise prefer our own floor.
  const nonUsd = currency !== "USD";
  const metaMin = metaMinimums?.[field] != null ? Number(metaMinimums[field]) : null;
  const minCents =
    metaMin != null && (nonUsd || field !== "min_daily_budget_low_freq")
      ? metaMin
      : FALLBACK_MIN_CENTS[field] ?? FALLBACK_MIN_CENTS.min_daily_budget_high_freq;

  if (!budget || budget < minCents) {
    return {
      pass: false,
      error: `Budget too low for ${objective}. Meta requires at least ${money(minCents)}/day.`,
      suggestion: `Increase budget to ${money(minCents)}/day or more.`,
    };
  }

  // Fat-finger ceiling. Warn (never block) so an obvious typo like 2,000 for 200
  // gets a second look on the ApprovalCard before real money moves.
  if (budget >= FAT_FINGER_CENTS) {
    return {
      pass: true,
      warning: `This sets spend to ${money(budget)}/day. Please confirm that's intentional and not a typo. A daily budget this size adds up fast. If it's right, go ahead and launch.`,
    };
  }

  // Advisory: conversions work better at the recommended level. Stays quiet on a
  // non-USD account, where our recommended figure is a dollar number we have no
  // grounds to restate in euros — better silent than confidently wrong.
  if (CONVERSION_OBJECTIVES.includes(objective) && budget < RECOMMENDED_LOW_FREQ_CENTS && !nonUsd) {
    return {
      pass: true,
      warning: `${money(budget)}/day is acceptable, but Meta recommends ~${money(RECOMMENDED_LOW_FREQ_CENTS)}/day for conversion campaigns to gather enough data for optimization. Consider increasing if results are slow.`,
    };
  }

  return { pass: true };
}
