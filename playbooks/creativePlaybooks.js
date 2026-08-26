/**
 * Creative playbooks — Phase C interfaces + stubs.
 * Awareness levels (Schwartz), hook patterns, archetypes, 5-part CTA.
 *
 * @typedef {"unaware" | "problem_aware" | "solution_aware" | "product_aware" | "most_aware"} AwarenessLevel
 * @typedef {"ugc" | "testimonial" | "demo" | "lifestyle" | "product_shot" | "talking_head"} CreativeArchetype
 * @typedef {"testing" | "scaling"} TestingPhase
 */

export const PLAYBOOK_META = {
  summary: "The raw building blocks for ad copy. Five stages of how much a reader already knows about their problem, plus opening hooks, headline shapes, and the standard ad formats like testimonial, demo, or lifestyle.",
  usedFor: "Feeds Creative Direction, which is the one that actually reaches the chat. Nothing else reads this directly.",
  lastReviewed: "2026-01-15",
  nextReviewDue: "2026-04-15",
  sources: [
    { name: "Eugene Schwartz — Breakthrough Advertising", url: "https://en.wikipedia.org/wiki/Breakthrough_Advertising", accessed: "2026-01-15" },
    { name: "David Ogilvy", url: "https://en.wikipedia.org/wiki/Confessions_of_an_Advertising_Man", accessed: "2026-01-15" },
    { name: "Demand Curve / Neal O'Grady", url: "https://www.demandcurve.com", accessed: "2025-12-15" },
  ],
  valuesToVerify: [],
};

/** Eugene Schwartz awareness stages — controls hook/messaging approach. */
export const AWARENESS_LEVELS = {
  unaware: { label: "Unaware", hookFocus: "introduce problem or curiosity" },
  problem_aware: { label: "Problem Aware", hookFocus: "amplify pain, offer hope" },
  solution_aware: { label: "Solution Aware", hookFocus: "differentiate your solution" },
  product_aware: { label: "Product Aware", hookFocus: "overcome objections, urgency" },
  most_aware: { label: "Most Aware", hookFocus: "remind, nudge, strong CTA" },
};

/** Hook variants by awareness — stub patterns for prompt injection. */
export const HOOK_VARIANTS = {
  unaware: ["curiosity gap", "pattern interrupt", "bold claim"],
  problem_aware: ["agitate", "empathy", "before state"],
  solution_aware: ["mechanism", "differentiation", "proof"],
  product_aware: ["objection", "urgency", "social proof"],
  most_aware: ["reminder", "benefit", "direct CTA"],
};

/** Creative archetypes — visual/format styles. */
export const CREATIVE_ARCHETYPES = {
  ugc: { label: "UGC", description: "User-generated style, authentic feel" },
  testimonial: { label: "Testimonial", description: "Review or case study focus" },
  demo: { label: "Demo", description: "Show the product in action" },
  lifestyle: { label: "Lifestyle", description: "Product in context, aspirational" },
  product_shot: { label: "Product Shot", description: "Clean product focus" },
  talking_head: { label: "Talking Head", description: "Person speaking to camera" },
};

/**
 * Hook patterns by creative angle — Ogilvy + Hormozi-aligned.
 * Each angle maps to proven patterns for opening lines (Meta primary text).
 * @see ANGLE_TYPES in src/lib/ads/pipeline/angles/angleTypes.js
 */
export const HOOK_PATTERNS_BY_ANGLE = {
  benefit: [
    "transformation statement (outcome in X days)",
    "specific benefit + proof",
    "dream outcome + perceived likelihood",
  ],
  promo: [
    "urgency + discount (limited time, % off)",
    "scarcity (X left, ends soon)",
    "specific offer + deadline",
  ],
  social_proof: [
    "review count or rating lead",
    "testimonial snippet (quote)",
    "user/customer count",
  ],
  curiosity: [
    "curiosity gap (what if, how, why)",
    "provocative question",
    "pattern interrupt / bold claim",
  ],
  lifestyle: [
    "aspirational end-state",
    "before/after feeling",
    "belonging or identity",
  ],
  comparison: [
    "old way vs new way contrast",
    "competitor vs us (implicit)",
    "before state → after state",
  ],
  authority: [
    "expert endorsement",
    "certification or press",
    "credential + benefit",
  ],
  stat_driven: [
    "specific number + outcome",
    "data point + timeframe",
    "percentage + result",
  ],
};

/**
 * Headline formulas by angle — structural patterns for Meta headlines (max 40 chars).
 * Ogilvy: benefit-led, specific, include brand when possible.
 */
export const HEADLINE_FORMULAS = {
  benefit: [
    "[Outcome] in [timeframe]",
    "[Transformation]. [Why].",
    "[Benefit] — [proof]",
  ],
  promo: [
    "[X]% OFF — [Urgency]",
    "[Deal] Today",
    "[Savings]. [Deadline].",
  ],
  social_proof: [
    "[Number] five-star reviews",
    "[Expert] recommends [product]",
    "[Proof] can't be wrong",
  ],
  curiosity: [
    "[Question]?",
    "What if [outcome]?",
    "[Bold claim]?",
  ],
  lifestyle: [
    "[Aspiration], delivered",
    "Your [moment], elevated",
    "[Identity]. [Benefit].",
  ],
  comparison: [
    "[Old] vs [New]",
    "[Competitor] promise. [Us] deliver.",
    "Before [X]. After [Y].",
  ],
  authority: [
    "[Expert] approved",
    "Recommended by [authority]",
    "[Credential] — [benefit]",
  ],
  stat_driven: [
    "[Number]% [result] in [timeframe]",
    "[Stat] in [days]",
    "[Data]. [Outcome].",
  ],
};

/**
 * CTA bank for Meta ads — Meta button types only (never on image).
 * Re-exported from placement playbook for backwards compatibility.
 */
export { META_CTA_TYPES as CTA_BANK_ECOMMERCE } from "./creativePlacementPlaybook";

/**
 * 5-part CTA framework — structure for strong CTAs.
 * urgency + action + benefit + friction_reducer + cta_text
 */
export const CTA_FRAMEWORK = {
  urgency: "Time or scarcity (e.g. 'Limited spots', 'Today only')",
  action: "Verb (e.g. 'Get', 'Start', 'Try')",
  benefit: "Outcome (e.g. 'clearer skin', 'more leads')",
  friction_reducer: "Remove hesitance (e.g. 'free trial', 'no credit card')",
  cta_text: "Button-style text (e.g. 'Shop Now', 'Learn More')",
};

/**
 * Infer awareness from campaign objective (stub).
 * @param {string} objective - Meta objective e.g. OUTCOME_SALES
 * @returns {AwarenessLevel}
 */
export function inferAwarenessFromObjective(objective) {
  const map = {
    OUTCOME_AWARENESS: "unaware",
    OUTCOME_ENGAGEMENT: "problem_aware",
    OUTCOME_TRAFFIC: "solution_aware",
    OUTCOME_LEADS: "product_aware",
    OUTCOME_SALES: "most_aware",
  };
  return map[objective] || "solution_aware";
}

/**
 * Get hook guidance for an awareness level.
 * @param {AwarenessLevel} level
 * @returns {string}
 */
export function getHookGuidanceForAwareness(level) {
  const def = AWARENESS_LEVELS[level] || AWARENESS_LEVELS.solution_aware;
  const variants = HOOK_VARIANTS[level] || HOOK_VARIANTS.solution_aware;
  return `${def.label}: ${def.hookFocus}. Hook patterns: ${variants.join(", ")}.`;
}
