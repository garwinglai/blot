/**
 * Blot MUST NOT DO — Phase E.
 * Meta-ad policy constraints; reference in prompts and validation.
 * @see Meta Ads Policies, Restricted Content
 */

/** @typedef {string} MustNotDoItem */

/**
 * MUST NOT DO — hard constraints for ad copy and campaigns.
 * Never suggest, generate, or approve copy that violates these.
 */
export const MUST_NOT_DO = [
  "Calculate break-even ROAS/CPA or other metrics — use system-computed values only",
  "Invent or assume AOV, margin, or performance metrics — user must provide",
  "Override system-determined structure (budget tiers, ad set count) with AI logic",
  "Misleading or false claims (e.g. guaranteed results, fake testimonials)",
  "Discriminatory or exclusionary targeting (protected classes)",
  "Prohibited products (weapons, drugs, adult content, counterfeit)",
  "Unsubstantiated medical or health claims (require disclaimers)",
  "Financial advice or investment promises (regulated)",
  "Political ads without proper verification (Meta policy)",
  "Before/after claims without documented substantiation",
  "Fake scarcity or false urgency",
  "Clone or counterfeit branding",
  "Personal attributes for targeting (race, religion, etc.)",
];

/**
 * Sensitive niches — Meta has stricter policies; recommend confirmation.
 * @see BusinessProfile.SENSITIVE_NICHES
 */
export const SENSITIVE_NICHE_CATEGORIES = ["politics", "health", "finance", "legal"];

/** Meta policy warning for sensitive niches. */
export const SENSITIVE_NICHE_META_WARNING =
  "Meta has stricter policies for this vertical. Ensure compliance with their Ads Policies and Restricted Content guidelines.";

/**
 * Get MUST NOT DO as prompt-ready text.
 * @returns {string}
 */
export function getMustNotDoPromptBlock() {
  return `MUST NOT DO — never suggest or generate:
${MUST_NOT_DO.map((item, i) => `${i + 1}. ${item}`).join("\n")}`;
}
