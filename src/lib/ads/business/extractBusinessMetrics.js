/**
 * Extract AOV and margin from user text for business_profile metadata.
 * Used to capture metrics from chat so break-even can be computed.
 */

/** @typedef {{ AOV?: number; grossMarginPercent?: number }} ExtractedMetrics */

/** @typedef {"fresh" | "lookalike"} AudienceType */

/** @typedef {{ amountCents: number, period: "daily" | "weekly" | "monthly" | "lifetime" | "ambiguous" }} BudgetExtraction */

/**
 * Convert budget to daily cents for Meta (daily or total).
 * Weekly/monthly are spread across days; total needs caller to provide duration.
 *
 * @param {number} amountCents - Amount in cents
 * @param {"daily"|"weekly"|"monthly"|"lifetime"} period
 * @returns {number | null} Daily budget in cents, or null for total (use duration)
 */
export function toDailyBudgetCents(amountCents, period) {
  if (!amountCents || amountCents <= 0) return null;
  switch (period) {
    case "daily":
      return amountCents;
    case "weekly":
      return Math.round(amountCents / 7);
    case "monthly":
      return Math.round(amountCents / 30);
    case "lifetime":
    case "total":
      return null;
    default:
      return null;
  }
}

