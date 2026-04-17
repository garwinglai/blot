/**
 * Funnel messaging playbook — angle priority by audience temperature.
 * These are CONVENTIONAL DEFAULTS, not hard science.
 * Priority order (not percentage weights) — specific percentages are NOT research-backed.
 * Override with user's actual performance data when available.
 *
 * Sources:
 * - Direct response marketing consensus: funnel-stage messaging progression
 * - Meta Business Help Center: Campaign objective alignment with funnel stages
 * - Industry conventional wisdom — NOT peer-reviewed research
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-04-17",
  nextReviewDue: "2026-07-17",
  sources: [
    { name: "Meta — Campaign Objectives", url: "https://www.facebook.com/business/help/1438417719786914", accessed: "2026-04-17" },
    { name: "Direct Response Marketing Consensus", url: "n/a — industry conventional wisdom", accessed: "2026-04-17" },
  ],
  valuesToVerify: ["ANGLE_PRIORITIES"],
  note: "These are starting defaults based on marketing convention. They are NOT backed by rigorous research with specific performance numbers. Blot should override with each user's actual creative performance data when available (via product_learnings). The priority order provides a reasonable starting point, nothing more.",
};

/**
 * Angle priority order per audience temperature.
 * Listed in priority order — first angle is the default lead, others are supporting.
 * NOT percentage weights.
 */
const ANGLE_PRIORITIES = {
  cold: {
    label: "Cold — never heard of you",
    priority: ["benefit", "curiosity", "social_proof", "promo"],
    reasoning: "Cold audiences need to understand what you do and why they should care. Benefit hooks earn attention. Promos on cold audiences perform poorly because there's no perceived value to discount yet.",
    objective_fit: ["OUTCOME_AWARENESS", "OUTCOME_TRAFFIC", "OUTCOME_ENGAGEMENT"],
  },
  warm: {
    label: "Warm — engaged but hasn't converted",
    priority: ["social_proof", "benefit", "promo", "urgency"],
    reasoning: "Warm audiences already know you. They need reasons to trust and act. Social proof and testimonials build confidence. Promos can accelerate conversion.",
    objective_fit: ["OUTCOME_LEADS", "OUTCOME_TRAFFIC"],
  },
  hot: {
    label: "Hot — ready to buy (cart abandoners, recent visitors, past purchasers)",
    priority: ["promo", "urgency", "social_proof", "benefit"],
    reasoning: "Hot audiences are ready. Direct offers and scarcity convert. Don't re-educate them — they already know the value.",
    objective_fit: ["OUTCOME_SALES"],
  },
};

/**
 * Get angle priority order for an audience temperature.
 * Returns priority order, NOT percentage weights.
 *
 * @param {"cold"|"warm"|"hot"} audienceTemperature
 * @returns {{ label: string, priority: string[], reasoning: string, objective_fit: string[] }}
 */
export function getAngleWeights(audienceTemperature) {
  return ANGLE_PRIORITIES[audienceTemperature] || ANGLE_PRIORITIES.cold;
}

/**
 * Get all funnel stage definitions.
 * @returns {object}
 */
export function getAllFunnelStages() {
  return { ...ANGLE_PRIORITIES };
}

/**
 * Infer audience temperature from Meta objective.
 * @param {string} objective - Meta objective e.g. OUTCOME_SALES
 * @returns {"cold"|"warm"|"hot"}
 */
export function inferTemperatureFromObjective(objective) {
  if (objective === "OUTCOME_SALES") return "hot";
  if (objective === "OUTCOME_LEADS" || objective === "OUTCOME_TRAFFIC") return "warm";
  return "cold";
}
