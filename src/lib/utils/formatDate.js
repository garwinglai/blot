/**
 * Format a date string as "Dec 13, 2024" or "December 13, 2024"
 * @param {string} dateStr - ISO date string (YYYY-MM-DD)
 * @param {Object} options - Formatting options
 * @param {boolean} options.longMonth - Use full month name (default: false)
 * @returns {string} Formatted date
 */
export function formatDate(dateStr, { longMonth = false } = {}) {
  if (!dateStr) return "";
  // Parse as local date to avoid timezone shift (dates are often date-only)
  const [year, month, day] = dateStr.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString("en-US", {
    month: longMonth ? "long" : "short",
    day: "numeric",
    year: "numeric",
  });
}
