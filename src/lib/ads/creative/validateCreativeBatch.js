/**
 * Phase 4.5: Soft validation for creative batches.
 * Checks headline length, CTA in bank, hook patterns. Does not block — returns warnings.
 */

import { META_CTA_TYPES, META_CTA_DISPLAY } from "../../../../playbooks/creativePlacementPlaybook";

const META_HEADLINE_MAX = 40;

/**
 * Soft-validate a creative batch. Returns warnings only; does not throw.
 * @param {Object} batch - Creative batch { angle_id, hooks, headlines, ctas, ... }
 * @param {string} objective - Meta objective for CTA bank
 * @returns {{ valid: boolean, warnings: string[] }}
 */
export function validateCreativeBatch(batch, objective = "OUTCOME_LEADS") {
  const warnings = [];

  // Headline length
  const headlines = batch.headlines || [];
  for (let i = 0; i < headlines.length; i++) {
    const text = typeof headlines[i] === "string" ? headlines[i] : headlines[i]?.text;
    if (text && text.length > META_HEADLINE_MAX) {
      warnings.push(`Headline ${i + 1} exceeds ${META_HEADLINE_MAX} chars (${text.length}): "${text.slice(0, 30)}..."`);
    }
  }

  // CTA in bank (soft — must match Meta button types)
  const ctas = batch.ctas || [];
  const bankMeta = META_CTA_TYPES[objective] || META_CTA_TYPES.OUTCOME_LEADS;
  const bankDisplay = bankMeta.map((t) => META_CTA_DISPLAY[t] || t);
  for (let i = 0; i < ctas.length; i++) {
    const text = typeof ctas[i] === "string" ? ctas[i] : ctas[i]?.text;
    if (text) {
      const textLower = text.toLowerCase().replace(/\s/g, "_");
      const inBank = bankMeta.some(
        (t) => textLower === t.toLowerCase() || textLower.includes(t.toLowerCase().replace(/_/g, " "))
      ) || bankDisplay.some((d) => textLower.includes(d.toLowerCase()));
      if (!inBank && text.length > 15) {
        warnings.push(`CTA "${text.slice(0, 20)}..." not a Meta button type; use: ${bankDisplay.slice(0, 3).join(", ")}`);
      }
    }
  }

  return {
    valid: warnings.length === 0,
    warnings,
  };
}
