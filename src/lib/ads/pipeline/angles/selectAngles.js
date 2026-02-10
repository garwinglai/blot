/**
 * Angle Selector
 *
 * Picks the right number and type of angles based on:
 * - Budget tier (micro -> fewer angles, large -> more)
 * - Funnel stage (cold -> awareness angles, hot -> conversion angles)
 * - Brand context (has promo? has social proof data?)
 * - Explicit user request (if specified)
 */

import { ANGLE_TYPES, ANGLE_KEYS, getAnglesForFunnel } from "./angleTypes";

// ── Budget tiers ─────────────────────────────────────────────────────

const BUDGET_TIERS = {
  micro:  { label: "Micro (<$20/day)",   min: 0,    max: 20,   angleCount: 2 },
  small:  { label: "Small ($20-50/day)",  min: 20,   max: 50,   angleCount: 3 },
  medium: { label: "Medium ($50-150/day)", min: 50,  max: 150,  angleCount: 4 },
  large:  { label: "Large ($150+/day)",   min: 150,  max: Infinity, angleCount: 4 },
};

/**
 * Determine budget tier from daily budget (in dollars)
 * @param {number|null} dailyBudget - Daily budget in dollars, null if unknown
 * @returns {Object} Budget tier definition
 */
export function getBudgetTier(dailyBudget) {
  if (!dailyBudget || dailyBudget <= 0) return BUDGET_TIERS.small; // Default
  for (const tier of Object.values(BUDGET_TIERS)) {
    if (dailyBudget >= tier.min && dailyBudget < tier.max) return tier;
  }
  return BUDGET_TIERS.large;
}

// ── Angle selection ──────────────────────────────────────────────────

/**
 * Select angles for a creative test batch.
 *
 * @param {Object} options
 * @param {number|null} options.dailyBudget - Daily budget in dollars
 * @param {string} options.funnelStage - "cold" | "warm" | "hot" (default: "cold")
 * @param {string|null} options.adGoal - "awareness" | "conversion" | "promo"
 * @param {boolean} options.hasPromoText - Whether user provided promo text
 * @param {boolean} options.hasSocialProof - Whether brand has review/testimonial data
 * @param {string[]|null} options.requestedAngles - Explicit angle keys from user
 * @param {string[]|null} options.excludeAngles - Angles to exclude (e.g., already tested)
 * @returns {{ angles: string[], tier: Object, reasoning: string }}
 */
export function selectAngles({
  dailyBudget = null,
  funnelStage = "cold",
  adGoal = "awareness",
  hasPromoText = false,
  hasSocialProof = false,
  requestedAngles = null,
  excludeAngles = null,
} = {}) {
  // If user explicitly requested angles, use those
  if (requestedAngles?.length > 0) {
    const valid = requestedAngles.filter((a) => ANGLE_TYPES[a]);
    if (valid.length > 0) {
      return {
        angles: valid,
        tier: getBudgetTier(dailyBudget),
        reasoning: `User requested: ${valid.join(", ")}`,
      };
    }
  }

  const tier = getBudgetTier(dailyBudget);
  const count = tier.angleCount;

  // Get funnel-compatible angles
  let candidates = getAnglesForFunnel(funnelStage);

  // Exclude already-tested angles
  if (excludeAngles?.length) {
    candidates = candidates.filter((a) => !excludeAngles.includes(a));
  }

  // Priority scoring
  const scored = candidates.map((key) => {
    let score = 0;
    const angle = ANGLE_TYPES[key];

    // Always include benefit as a baseline
    if (key === "benefit") score += 3;

    // Boost promo if user has promo text
    if (key === "promo" && hasPromoText) score += 5;

    // Boost social proof if brand has reviews
    if ((key === "social_proof" || key === "authority") && hasSocialProof) score += 4;

    // Goal-based boosting
    if (adGoal === "awareness" && (key === "curiosity" || key === "lifestyle")) score += 3;
    if (adGoal === "conversion" && (key === "social_proof" || key === "stat_driven")) score += 3;
    if (adGoal === "promo" && key === "promo") score += 5;

    // Funnel stage boosting
    if (funnelStage === "cold" && key === "curiosity") score += 2;
    if (funnelStage === "hot" && (key === "promo" || key === "social_proof")) score += 2;

    // Add small random factor for variety across batches
    score += Math.random() * 1.5;

    return { key, score };
  });

  // Sort by score descending, take top N
  scored.sort((a, b) => b.score - a.score);
  const selected = scored.slice(0, count).map((s) => s.key);

  // Ensure variety — if all angles are same concept_type, swap last for something different
  if (selected.length >= 3) {
    const conceptTypes = selected.map((k) => ANGLE_TYPES[k].concept_type);
    const unique = new Set(conceptTypes);
    if (unique.size === 1) {
      // Find a different concept type from remaining candidates
      const different = scored
        .slice(count)
        .find((s) => ANGLE_TYPES[s.key].concept_type !== conceptTypes[0]);
      if (different) {
        selected[selected.length - 1] = different.key;
      }
    }
  }

  return {
    angles: selected,
    tier,
    reasoning: `Budget tier: ${tier.label}, Funnel: ${funnelStage}, Goal: ${adGoal}. Selected ${selected.length} angles: ${selected.map((k) => ANGLE_TYPES[k].name).join(", ")}`,
  };
}
