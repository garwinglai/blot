/**
 * Format a date string as "Dec 13, 2024" or "December 13, 2024"
 * @param {string} dateStr - ISO date string (YYYY-MM-DD or full ISO timestamp)
 * @param {Object} options - Formatting options
 * @param {boolean} options.longMonth - Use full month name (default: false)
 * @returns {string} Formatted date
 */
export function formatDate(dateStr, { longMonth = false } = {}) {
  if (!dateStr) return "";

  let date;
  // Handle full ISO timestamp (e.g., "2025-01-08T14:30:00.000Z")
  if (dateStr.includes("T")) {
    date = new Date(dateStr);
  } else {
    // Parse as local date to avoid timezone shift (dates are often date-only)
    const [year, month, day] = dateStr.split("-").map(Number);
    date = new Date(year, month - 1, day);
  }

  // Check for invalid date
  if (isNaN(date.getTime())) return "";

  return date.toLocaleDateString("en-US", {
    month: longMonth ? "long" : "short",
    day: "numeric",
    year: "numeric",
  });
}
