/**
 * Budget formatting and normalization utilities.
 * Single source of truth for budget_display and daily conversion.
 */

const PERIOD_LABELS = { daily: "day", weekly: "week", monthly: "month" };

/**
 * Format budget cents + period into display string: "$150/day", "$300/week", "$500 total"
 */
export function formatBudgetDisplay(cents, period) {
  const dollars = (cents / 100).toFixed(0);
  if (period === "total" || period === "lifetime") return `$${dollars} total`;
  return `$${dollars}/${PERIOD_LABELS[period] || "day"}`;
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
