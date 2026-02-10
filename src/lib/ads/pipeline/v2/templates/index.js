/**
 * V2 Template Registry
 *
 * 12 proven ad layout patterns. Each template defines normalized (0-1) region
 * positions. Layout is fully deterministic — no LLM adjustments to geometry.
 *
 * Regions use normalized coordinates:
 *   x, y = position of the element anchor point (0.0 – 1.0)
 *   maxWidth, maxHeight = maximum extent as fraction of canvas
 *   anchor = where the position point sits on the element
 *
 * charLimits = max character counts per text region (headline / subhead).
 *   Based on font size relative to region width — keeps copy from overflowing.
 */

export const TEMPLATES = {
  // ── Product-forward layouts ────────────────────────────────────────

  hero_center_text_split: {
    name: "Hero Center with Text Above/Below",
    bestFor: ["benefit", "promo", "lifestyle"],
    bestFormats: ["square", "portrait"],
    regions: {
      headline: { x: 0.5, y: 0.08, maxWidth: 0.8, anchor: "top-center" },
      product:  { x: 0.5, y: 0.45, maxWidth: 0.6, maxHeight: 0.5, anchor: "center" },
      subhead:  { x: 0.5, y: 0.78, maxWidth: 0.75, anchor: "top-center" },
      logo:     { x: 0.9, y: 0.05, maxWidth: 0.1, anchor: "top-right" },
    },
    charLimits: { headline: 35, subhead: 60 },
    textBehindProduct: false,
  },

  text_left_product_right: {
    name: "Text Left, Product Right (Split)",
    bestFor: ["benefit", "comparison", "authority"],
    bestFormats: ["square", "landscape"],
    regions: {
      headline: { x: 0.05, y: 0.18, maxWidth: 0.42, anchor: "top-left" },
      subhead:  { x: 0.05, y: 0.48, maxWidth: 0.42, anchor: "top-left" },
      product:  { x: 0.72, y: 0.5, maxWidth: 0.45, maxHeight: 0.75, anchor: "center" },
      logo:     { x: 0.05, y: 0.05, maxWidth: 0.1, anchor: "top-left" },
    },
    charLimits: { headline: 25, subhead: 50 },
    textBehindProduct: false,
  },

  full_bleed_overlay: {
    name: "Full Bleed Product with Text Overlay",
    bestFor: ["lifestyle", "benefit", "curiosity"],
    bestFormats: ["square", "portrait", "story"],
    regions: {
      product:  { x: 0.5, y: 0.4, maxWidth: 0.85, maxHeight: 0.7, anchor: "center" },
      headline: { x: 0.5, y: 0.1, maxWidth: 0.8, anchor: "top-center" },
      subhead:  { x: 0.5, y: 0.82, maxWidth: 0.7, anchor: "top-center" },
      logo:     { x: 0.5, y: 0.05, maxWidth: 0.12, anchor: "top-center" },
    },
    charLimits: { headline: 30, subhead: 55 },
    textBehindProduct: true,
  },

  product_grid: {
    name: "Product Grid (Multiple Products)",
    bestFor: ["benefit", "promo"],
    bestFormats: ["square"],
    regions: {
      headline: { x: 0.5, y: 0.06, maxWidth: 0.85, anchor: "top-center" },
      product:  { x: 0.5, y: 0.48, maxWidth: 0.85, maxHeight: 0.55, anchor: "center" },
      subhead:  { x: 0.5, y: 0.82, maxWidth: 0.7, anchor: "top-center" },
      logo:     { x: 0.9, y: 0.05, maxWidth: 0.08, anchor: "top-right" },
    },
    charLimits: { headline: 35, subhead: 55 },
    textBehindProduct: false,
  },

  // ── Text-forward layouts ───────────────────────────────────────────

  minimal_typography: {
    name: "Typography-First (Minimal Product)",
    bestFor: ["curiosity", "stat_driven", "authority"],
    bestFormats: ["square", "portrait", "landscape"],
    regions: {
      headline: { x: 0.5, y: 0.35, maxWidth: 0.8, anchor: "center" },
      subhead:  { x: 0.5, y: 0.58, maxWidth: 0.65, anchor: "top-center" },
      product:  { x: 0.82, y: 0.85, maxWidth: 0.25, maxHeight: 0.25, anchor: "bottom-right" },
      logo:     { x: 0.5, y: 0.06, maxWidth: 0.12, anchor: "top-center" },
    },
    charLimits: { headline: 30, subhead: 50 },
    textBehindProduct: false,
  },

  bold_stat_hero: {
    name: "Bold Stat / Number Hero",
    bestFor: ["stat_driven", "social_proof", "promo"],
    bestFormats: ["square", "portrait"],
    regions: {
      headline: { x: 0.5, y: 0.3, maxWidth: 0.85, anchor: "center" },
      subhead:  { x: 0.5, y: 0.55, maxWidth: 0.7, anchor: "top-center" },
      product:  { x: 0.75, y: 0.82, maxWidth: 0.35, maxHeight: 0.3, anchor: "bottom-right" },
      logo:     { x: 0.08, y: 0.06, maxWidth: 0.1, anchor: "top-left" },
    },
    charLimits: { headline: 35, subhead: 55 },
    textBehindProduct: false,
  },

  // ── Strategy-specific layouts ──────────────────────────────────────

  testimonial_card: {
    name: "Testimonial / Quote Card",
    bestFor: ["social_proof", "authority"],
    bestFormats: ["square", "portrait"],
    regions: {
      headline: { x: 0.5, y: 0.15, maxWidth: 0.8, anchor: "top-center" },
      subhead:  { x: 0.5, y: 0.55, maxWidth: 0.65, anchor: "top-center" },
      product:  { x: 0.5, y: 0.82, maxWidth: 0.3, maxHeight: 0.2, anchor: "center" },
      logo:     { x: 0.9, y: 0.05, maxWidth: 0.08, anchor: "top-right" },
    },
    charLimits: { headline: 35, subhead: 60 },
    textBehindProduct: false,
  },

  promo_banner: {
    name: "Promo Banner (Discount Dominant)",
    bestFor: ["promo"],
    bestFormats: ["square", "landscape", "story"],
    regions: {
      headline: { x: 0.5, y: 0.12, maxWidth: 0.85, anchor: "top-center" },
      product:  { x: 0.35, y: 0.55, maxWidth: 0.4, maxHeight: 0.45, anchor: "center" },
      subhead:  { x: 0.75, y: 0.5, maxWidth: 0.4, anchor: "center" },
      logo:     { x: 0.08, y: 0.06, maxWidth: 0.1, anchor: "top-left" },
    },
    charLimits: { headline: 35, subhead: 40 },
    textBehindProduct: false,
  },

  // ── Format-specific layouts ────────────────────────────────────────

  story_vertical: {
    name: "Story / Vertical (9:16 Optimized)",
    bestFor: ["benefit", "lifestyle", "promo", "curiosity"],
    bestFormats: ["story", "portrait"],
    regions: {
      logo:     { x: 0.5, y: 0.04, maxWidth: 0.12, anchor: "top-center" },
      headline: { x: 0.5, y: 0.12, maxWidth: 0.85, anchor: "top-center" },
      product:  { x: 0.5, y: 0.48, maxWidth: 0.75, maxHeight: 0.4, anchor: "center" },
      subhead:  { x: 0.5, y: 0.74, maxWidth: 0.8, anchor: "top-center" },
    },
    charLimits: { headline: 35, subhead: 60 },
    textBehindProduct: false,
  },

  landscape_hero: {
    name: "Landscape Hero (16:9 Optimized)",
    bestFor: ["benefit", "lifestyle", "comparison"],
    bestFormats: ["landscape"],
    regions: {
      product:  { x: 0.28, y: 0.5, maxWidth: 0.4, maxHeight: 0.8, anchor: "center" },
      headline: { x: 0.68, y: 0.2, maxWidth: 0.5, anchor: "top-center" },
      subhead:  { x: 0.68, y: 0.55, maxWidth: 0.45, anchor: "top-center" },
      logo:     { x: 0.92, y: 0.08, maxWidth: 0.08, anchor: "top-right" },
    },
    charLimits: { headline: 30, subhead: 45 },
    textBehindProduct: false,
  },

  // ── Immersive / editorial layouts ──────────────────────────────────

  lifestyle_immersive: {
    name: "Lifestyle Immersive (Full Scene)",
    bestFor: ["lifestyle", "curiosity"],
    bestFormats: ["square", "portrait", "story"],
    regions: {
      product:  { x: 0.5, y: 0.5, maxWidth: 0.9, maxHeight: 0.9, anchor: "center" },
      headline: { x: 0.5, y: 0.12, maxWidth: 0.75, anchor: "top-center" },
      subhead:  { x: 0.5, y: 0.85, maxWidth: 0.65, anchor: "top-center" },
      logo:     { x: 0.08, y: 0.06, maxWidth: 0.1, anchor: "top-left" },
    },
    charLimits: { headline: 28, subhead: 50 },
    textBehindProduct: true,
  },

  before_after_split: {
    name: "Before/After Split (Comparison)",
    bestFor: ["comparison", "stat_driven"],
    bestFormats: ["square", "landscape"],
    regions: {
      headline: { x: 0.5, y: 0.08, maxWidth: 0.85, anchor: "top-center" },
      product:  { x: 0.7, y: 0.5, maxWidth: 0.4, maxHeight: 0.55, anchor: "center" },
      subhead:  { x: 0.25, y: 0.5, maxWidth: 0.35, anchor: "center" },
      logo:     { x: 0.9, y: 0.06, maxWidth: 0.08, anchor: "top-right" },
    },
    charLimits: { headline: 35, subhead: 35 },
    textBehindProduct: false,
  },
};

/** All template IDs */
export const TEMPLATE_IDS = Object.keys(TEMPLATES);

/**
 * Look up a template by ID.
 * @param {string} id
 * @returns {Object|null}
 */
export function getTemplate(id) {
  return TEMPLATES[id] || null;
}

/**
 * Find templates compatible with an angle + format.
 * @param {string} angle
 * @param {string} format - "square" | "portrait" | "landscape" | "story"
 * @returns {{ id: string, template: Object }[]}
 */
export function getTemplatesForAngle(angle, format) {
  return TEMPLATE_IDS
    .map((id) => ({ id, template: TEMPLATES[id] }))
    .filter(({ template }) =>
      template.bestFor.includes(angle) &&
      template.bestFormats.includes(format)
    );
}
