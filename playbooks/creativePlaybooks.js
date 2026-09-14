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

