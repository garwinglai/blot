/**
 * Creative Angle Types
 *
 * 8 strategic angles that map to creativeDirection.js concept_type + design_approach.
 * Each angle represents a proven ad strategy pattern used by agencies.
 */

export const ANGLE_TYPES = {
  benefit: {
    name: "Benefit-Led",
    description: "Leads with the primary product benefit or transformation",
    concept_type: "benefit-focused",
    design_approach: "feature-focused",
    energy_level: "moderate",
    headline_energy: "speak",
    hero_word_strategy: "benefit",
    funnel_stages: ["cold", "warm"],
    example: "Wake up with glass-clear skin",
  },

  promo: {
    name: "Promo / Offer",
    description: "Leads with a discount, limited offer, or urgency trigger",
    concept_type: "promo-centric",
    design_approach: "bold",
    energy_level: "energetic",
    headline_energy: "shout",
    hero_word_strategy: "number",
    funnel_stages: ["warm", "hot"],
    example: "40% OFF — This Weekend Only",
  },

  social_proof: {
    name: "Social Proof",
    description: "Leads with reviews, testimonials, user count, or trust signals",
    concept_type: "stat-driven",
    design_approach: "minimal",
    energy_level: "calm",
    headline_energy: "speak",
    hero_word_strategy: "number",
    funnel_stages: ["warm", "hot"],
    example: "12,847 five-star reviews can't be wrong",
  },

  curiosity: {
    name: "Curiosity / Question",
    description: "Leads with a provocative question or intriguing hook",
    concept_type: "question-based",
    design_approach: "dynamic",
    energy_level: "moderate",
    headline_energy: "speak",
    hero_word_strategy: "keyword",
    funnel_stages: ["cold"],
    example: "What if your moisturizer actually worked?",
  },

  lifestyle: {
    name: "Lifestyle / Aspirational",
    description: "Shows the aspirational end-state or lifestyle the product enables",
    concept_type: "lifestyle",
    design_approach: "dynamic",
    energy_level: "calm",
    headline_energy: "whisper",
    hero_word_strategy: "benefit",
    funnel_stages: ["cold", "warm"],
    example: "Your morning, elevated",
  },

  comparison: {
    name: "Comparison / Before-After",
    description: "Contrasts the old way vs the new way, or competitor vs product",
    concept_type: "benefit-focused",
    design_approach: "bold",
    energy_level: "moderate",
    headline_energy: "speak",
    hero_word_strategy: "keyword",
    funnel_stages: ["cold", "warm"],
    example: "Other serums promise. Ours delivers.",
  },

  authority: {
    name: "Authority / Trust",
    description: "Leads with expertise, certifications, endorsements, or press mentions",
    concept_type: "stat-driven",
    design_approach: "minimal",
    energy_level: "calm",
    headline_energy: "speak",
    hero_word_strategy: "brand_name",
    funnel_stages: ["warm", "hot"],
    example: "Recommended by 9 out of 10 dermatologists",
  },

  stat_driven: {
    name: "Stat / Data-Led",
    description: "Leads with a compelling statistic, number, or data point",
    concept_type: "stat-driven",
    design_approach: "bold",
    energy_level: "energetic",
    headline_energy: "shout",
    hero_word_strategy: "number",
    funnel_stages: ["cold", "warm"],
    example: "87% saw results in 14 days",
  },
};

/**
 * All angle keys for iteration
 */
export const ANGLE_KEYS = Object.keys(ANGLE_TYPES);

/**
 * Get angle definition by key
 * @param {string} key - Angle key (e.g., "benefit", "promo")
 * @returns {Object|null} Angle definition or null
 */
export function getAngle(key) {
  return ANGLE_TYPES[key] || null;
}

/**
 * Get angles compatible with a funnel stage
 * @param {string} stage - "cold" | "warm" | "hot"
 * @returns {string[]} Array of angle keys
 */
export function getAnglesForFunnel(stage) {
  return ANGLE_KEYS.filter((key) => ANGLE_TYPES[key].funnel_stages.includes(stage));
}
