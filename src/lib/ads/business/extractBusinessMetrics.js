/**
 * Extract AOV and margin from user text for business_profile metadata.
 * Used to capture metrics from chat so break-even can be computed.
 */

/** @typedef {{ AOV?: number; grossMarginPercent?: number }} ExtractedMetrics */

/**
 * Extract AOV (dollars) and gross margin (%) from text.
 * Returns values in storage format: AOV in cents, margin 0–100.
 * @param {string} text - User message or concatenated history
 * @returns {ExtractedMetrics}
 */
export function extractBusinessMetricsFromText(text) {
  if (!text || typeof text !== "string") return {};
  const normalized = text.replace(/\s+/g, " ").toLowerCase();
  const result = /** @type {ExtractedMetrics} */ ({});

  // AOV: "aov is $80", "aov of 80", "average order value $80", "aov: 80"
  const aovMatch = normalized.match(
    /(?:aov|average\s*order\s*value)\s*(?:is|of|:)?\s*\$?\s*(\d+(?:\.\d+)?)/i
  );
  if (aovMatch) {
    const dollars = parseFloat(aovMatch[1]);
    if (!Number.isNaN(dollars) && dollars > 0) result.AOV = Math.round(dollars * 100);
  }

  // Margin: "margin is 40%", "margin of 40%", "40% margin", "gross margin 40"
  const marginMatch =
    normalized.match(/(?:margin|gross\s*margin)\s*(?:is|of|:)?\s*(\d+(?:\.\d+)?)\s*%?/i) ||
    normalized.match(/(\d+(?:\.\d+)?)\s*%\s*(?:margin|gross\s*margin)/i);
  if (marginMatch) {
    const pct = parseFloat(marginMatch[1]);
    if (!Number.isNaN(pct) && pct >= 0 && pct <= 100) result.grossMarginPercent = pct;
  }

  return result;
}
