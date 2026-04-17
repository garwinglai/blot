/**
 * Creative strategy by business type — recommendations, NOT hard locks.
 * Surfaces research-backed defaults. User's own data overrides when available.
 * Do NOT hardcode specific performance multipliers.
 *
 * Sources:
 * - Meta Creative Shop: Creative best practices by vertical
 * - Triple Whale 2025: E-commerce creative performance benchmarks
 * - Meta Business Help Center: Ad format recommendations
 */

export const PLAYBOOK_META = {
  lastReviewed: "2026-04-17",
  nextReviewDue: "2026-07-17",
  sources: [
    { name: "Meta Creative Shop", url: "https://www.facebook.com/business/creative-hub", accessed: "2026-04-17" },
    { name: "Triple Whale — Creative Benchmarks", url: "https://www.triplewhale.com/benchmarks", accessed: "2026-04-17" },
    { name: "Meta — Ad Format Guide", url: "https://www.facebook.com/business/ads-guide", accessed: "2026-04-17" },
  ],
  valuesToVerify: ["STRATEGIES"],
  note: "Starting defaults only. Blot learns what works per user. No hardcoded performance multipliers — actual data overrides these recommendations.",
};

const STRATEGIES = {
  ecommerce: {
    label: "E-commerce",
    formats: [
      { type: "single_image", priority: "high", note: "Product-forward with clear pricing. UGC-style typically outperforms polished studio (Meta Creative Shop data)." },
      { type: "carousel", priority: "high", note: "Multiple products or product angles. Strong for consideration." },
      { type: "video", priority: "medium", note: "Product demos, unboxing, UGC testimonials. 15-30 seconds." },
    ],
    anglePriority: ["benefit", "social_proof", "promo", "curiosity"],
    imageDirection: "Product-forward. Real-world context over white backgrounds. UGC-style imagery recommended as a starting point.",
    copyGuidance: "Lead with outcome/benefit, not features. Include price when competitive. Short primary text (125 chars or less).",
    ctaPrimary: "SHOP_NOW",
    ctaSecondary: "LEARN_MORE",
  },

  service_local: {
    label: "Local Service",
    formats: [
      { type: "single_image", priority: "high", note: "Before/after photos, team photos, work examples. Trust and proximity matter most." },
      { type: "carousel", priority: "high", note: "Portfolio of work examples. Before/after sequences." },
      { type: "video", priority: "medium", note: "Customer testimonials, behind-the-scenes. Shows real people and real results." },
    ],
    anglePriority: ["social_proof", "benefit", "authority", "urgency"],
    imageDirection: "Real photos of work, team, location. Before/after comparisons. Faces build trust. Avoid stock photos.",
    copyGuidance: "Include service area ('serving [city/area]'). Reference reviews/ratings. Local proof points.",
    ctaPrimary: "GET_QUOTE",
    ctaSecondary: "CALL_NOW",
  },

  service_online: {
    label: "Online Service",
    formats: [
      { type: "single_image", priority: "high", note: "Problem-solution framing. Results/outcomes over features." },
      { type: "video", priority: "high", note: "Video testimonials outperform static for services you can't photograph (Meta Creative Shop). Case studies, walkthroughs." },
      { type: "carousel", priority: "medium", note: "Step-by-step process, case study breakdown, multiple testimonials." },
    ],
    anglePriority: ["benefit", "social_proof", "curiosity", "authority"],
    imageDirection: "Problem-solution visuals. Data/results screenshots. Client testimonials with faces. Process diagrams if simple.",
    copyGuidance: "Lead with the problem you solve, not your service name. Specific outcomes ('saved 10 hours/week'). Case study references.",
    ctaPrimary: "SIGN_UP",
    ctaSecondary: "LEARN_MORE",
  },

  saas: {
    label: "SaaS",
    formats: [
      { type: "single_image", priority: "high", note: "UI screenshots with annotation. Feature highlights. ROI framing." },
      { type: "video", priority: "high", note: "Product demos (30-60s), feature walkthroughs. Screen recordings with narration." },
      { type: "carousel", priority: "medium", note: "Feature tour, comparison vs alternatives, step-by-step onboarding." },
    ],
    anglePriority: ["benefit", "curiosity", "authority", "social_proof"],
    imageDirection: "Clean UI screenshots, annotated. Dashboard/result previews. Comparison layouts. Avoid generic stock.",
    copyGuidance: "Free trial hooks work. ROI framing ('save X hours', 'reduce Y by Z%'). Comparison angles against status quo or competitors.",
    ctaPrimary: "SIGN_UP",
    ctaSecondary: "LEARN_MORE",
  },
};

/**
 * Get creative strategy for a business type.
 * Returns recommendations — NOT hard rules.
 *
 * @param {string} businessType - "ecommerce" | "service_local" | "service_online" | "saas"
 * @returns {{ label: string, formats: object[], anglePriority: string[], imageDirection: string, copyGuidance: string, ctaPrimary: string, ctaSecondary: string }}
 */
export function getCreativeStrategy(businessType) {
  return STRATEGIES[businessType] || STRATEGIES.ecommerce;
}

/**
 * Get recommended ad formats for a business type, sorted by priority.
 * @param {string} businessType
 * @returns {{ type: string, priority: string, note: string }[]}
 */
export function getRecommendedFormats(businessType) {
  const strategy = STRATEGIES[businessType] || STRATEGIES.ecommerce;
  return strategy.formats;
}

/**
 * Get all supported business types.
 * @returns {string[]}
 */
export function getSupportedBusinessTypes() {
  return Object.keys(STRATEGIES);
}
