/**
 * Utility functions for campaign detail formatting
 */

export function formatCurrency(cents) {
  if (!cents) return "$0.00";
  return `$${(cents / 100).toFixed(2)}`;
}

// Ad set budget for a glance: per-day, lifetime total, or "Campaign" when the
// budget lives at the campaign level (CBO). Shared by the table and card so both
// read the same way.
export function formatAdSetBudget(adset) {
  if (adset.dailyBudget) return `${formatCurrency(adset.dailyBudget)}/day`;
  if (adset.lifetimeBudget) return `${formatCurrency(adset.lifetimeBudget)} total`;
  return "Campaign";
}

export function formatNumber(num) {
  if (!num) return "0";
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return num.toLocaleString();
}

export function formatDate(dateString) {
  if (!dateString) return "—";
  const date = new Date(dateString);
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Extract results (conversions) count from an insight row's actions array.
 * Prioritizes purchase, then lead/registration, then link clicks.
 */
export function extractResultsFromInsightRow(row) {
  const actions = row?.actions || [];
  if (!Array.isArray(actions) || actions.length === 0) return 0;
  const priorityTypes = [
    ["purchase", "omni_purchase"],
    ["lead", "complete_registration"],
    ["link_click", "landing_page_view"],
  ];
  for (const types of priorityTypes) {
    const count = actions
      .filter((a) => types.some((t) => (a.action_type || "").includes(t)))
      .reduce((sum, a) => sum + parseInt(a.value || 0, 10), 0);
    if (count > 0) return count;
  }
  return 0;
}
