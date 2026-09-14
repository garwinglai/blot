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

