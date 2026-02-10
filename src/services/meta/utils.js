/**
 * Shared Meta Marketing API utility functions.
 */

/**
 * Normalize an ad account ID to always include the "act_" prefix.
 * @param {string} adAccountId - Raw ad account ID (with or without "act_" prefix)
 * @returns {string} Normalized ID with "act_" prefix
 */
export function normalizeAdAccountId(adAccountId) {
  if (!adAccountId) return adAccountId;
  const id = String(adAccountId).trim();
  return id.startsWith("act_") ? id : `act_${id}`;
}
