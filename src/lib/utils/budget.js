import { formatMoney } from "@/lib/utils/money";

/**
 * Budget formatting and normalization utilities.
 * Single source of truth for budget_display and daily conversion.
 */

const PERIOD_LABELS = { daily: "day", weekly: "week", monthly: "month" };

/**
 * Format budget cents + period into a display string: "$150/day", "€300/week",
 * "$500 total".
 *
 * ⚠️ THE OUTPUT OF THIS IS PERSISTED into plan_data.budget_display, so format at
 * READ time and never bake a symbol into a stored row — otherwise an account
 * whose currency is corrected later is stranded with the old one.
 */
export function formatBudgetDisplay(cents, period, currency = "USD") {
  const amount = formatMoney(cents, currency, { precision: "whole" });
  if (period === "total" || period === "lifetime") return `${amount} total`;
  return `${amount}/${PERIOD_LABELS[period] || "day"}`;
}

/**
 * Convert per-period budget cents to daily equivalent for deterministic calculations.
 * @param {number} cents - Budget in cents for the given period
 * @param {string} period - "daily" | "weekly" | "monthly" | "total"
 * @param {number} [durationDays=14] - Campaign duration (only used when period is "total")
 */
export function toDailyCents(cents, period, durationDays = 14) {
  if (!cents || cents <= 0) return 0;
  switch (period) {
    case "weekly": return Math.round(cents / 7);
    case "monthly": return Math.round(cents / 30);
    case "total":
    case "lifetime": return Math.round(cents / Math.max(durationDays, 1));
    default: return cents;
  }
}


/**
 * The daily spend a plan actually runs at.
 *
 * ⚠️ READ THIS BEFORE TOUCHING A BUDGET FIELD. On a DAILY plan, `budget_cents`
 * holds the TOTAL over the run — buildBudgetUpdate writes `cents * days` — while
 * `budget_period` still says "daily". So `toDailyCents(budget_cents,
 * budget_period)` returns the whole run's spend as if it were one day's, which is
 * a 30x overstatement on a 30-day plan. `daily_budget_cents` is the truth and
 * must win. (Seen in prod: the Review page offered "$1,500/day" on a $50/day
 * plan, on the last screen before launch.)
 *
 * `budget_cents` is only safe to convert when there is no daily figure at all,
 * which is the lifetime case — there `budget_period` is "lifetime" and the
 * conversion is correct.
 */
export function planDailyCents(planData, { durationDays = null } = {}) {
  const pd = planData || {};
  if (pd.daily_budget_cents > 0) return pd.daily_budget_cents;
  if (!(pd.budget_cents > 0)) return 0;
  const days = durationDays ?? pd.schedule?.duration_days ?? 14;
  return toDailyCents(pd.budget_cents, pd.budget_period || "daily", days);
}
