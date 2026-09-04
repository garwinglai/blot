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
 * Round a daily-budget figure to a whole dollar so chat copy, card prefill,
 * and any other place we surface the recommended daily all show the same
 * number. The strategist computes daily as projected_cpa × 50 / duration,
 * which rarely yields an integer. Rounding to whole dollars keeps the math
 * tight (the recommendation matches what a user would calculate themselves)
 * while dropping cents that don't influence the decision.
 *
 *   $3,892.86 → $3,893
 *   $447.21   → $447
 *   $72.40    → $72
 *
 * Returns cents. Returns null when input is null/undefined.
 *
 * Source of truth for: StrategistBudgetScheduleCard prefill, LLM system-prompt rounding rule.
 */
export function roundDailyForDisplayCents(cents) {
  if (cents == null || !Number.isFinite(cents)) return null;
  return Math.round(cents / 100) * 100;
}

/**
 * Convenience: rounded daily as whole-dollar number (not cents).
 * Useful for input field initial values.
 */
export function roundDailyForDisplayDollars(cents) {
  const rounded = roundDailyForDisplayCents(cents);
  return rounded == null ? null : Math.round(rounded / 100);
}
