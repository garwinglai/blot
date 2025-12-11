/**
 * Typography parsing utilities for brand-kit storage format
 *
 * DB storage format: [mode, ...values] where mode is "styles" or "fonts"
 * API format: { mode: string, values: string[] }
 */

/**
 * Parse typography from DB storage format to API response format
 * @param {string[]} stored - Array from DB [mode, ...values] or legacy [values...]
 * @returns {{ mode: string, values: string[] }}
 */
export function parseTypographyFromStorage(stored) {
  const storedTypography = stored || [];

  if (storedTypography.length > 0 && (storedTypography[0] === "styles" || storedTypography[0] === "fonts")) {
    // New format: [mode, ...values]
    return {
      mode: storedTypography[0],
      values: storedTypography.slice(1),
    };
  }

  // Old format: plain array of style names, treat as styles mode
  return {
    mode: "styles",
    values: storedTypography,
  };
}

/**
 * Format typography from API request format to DB storage format
 * @param {{ mode?: string, values?: string[] } | string[]} data - API request data
 * @returns {string[]} - Array for DB storage [mode, ...values]
 */
export function formatTypographyForStorage(data) {
  if (data?.mode && Array.isArray(data.values)) {
    return [data.mode, ...data.values];
  }
  // Fallback for old format (plain array)
  return data;
}
