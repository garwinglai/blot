/**
 * Layout Templates
 *
 * 12 proven ad layout patterns. Each template defines normalized (0-1) region
 * positions that constrain the LLM's layout decisions. The LLM can adjust
 * positions by ±15% from defaults, but must stay within the structural pattern.
 *
 * Regions use normalized coordinates:
 *   x, y = position of element anchor point (0.0 - 1.0)
 *   maxWidth = maximum width as fraction of canvas (0.0 - 1.0)
 *   maxHeight = maximum height as fraction of canvas (0.0 - 1.0)
 *   anchor = where the position point sits on the element
 */

export const LAYOUT_TEMPLATES = {
  // ── Product-forward layouts ────────────────────────────────────────

  hero_center_text_split: {
    name: "Hero Center with Text Above/Below",
    bestFor: ["benefit", "promo", "lifestyle"],
    bestFormats: ["square", "portrait"],
    regions: {
      headline: { x: 0.5, y: 0.08, maxWidth: 0.8, anchor: "top-center" },
      product:  { x: 0.5, y: 0.45, maxWidth: 0.6, maxHeight: 0.5, anchor: "center" },
      subhead:  { x: 0.5, y: 0.78, maxWidth: 0.75, anchor: "top-center" },
      cta:      { x: 0.5, y: 0.9, maxWidth: 0.4, anchor: "center" },
      logo:     { x: 0.9, y: 0.05, maxWidth: 0.1, anchor: "top-right" },
    },
    textBehindProduct: false,
    backgroundDensity: "moderate",
  },

  text_left_product_right: {
    name: "Text Left, Product Right (Split)",
    bestFor: ["benefit", "comparison", "authority"],
    bestFormats: ["square", "landscape"],
    regions: {
      headline: { x: 0.05, y: 0.18, maxWidth: 0.42, anchor: "top-left" },
      subhead:  { x: 0.05, y: 0.48, maxWidth: 0.42, anchor: "top-left" },
      cta:      { x: 0.05, y: 0.78, maxWidth: 0.3, anchor: "bottom-left" },
      product:  { x: 0.72, y: 0.5, maxWidth: 0.45, maxHeight: 0.75, anchor: "center" },
      logo:     { x: 0.05, y: 0.05, maxWidth: 0.1, anchor: "top-left" },
    },
    textBehindProduct: false,
    backgroundDensity: "minimal",
  },

  full_bleed_overlay: {
    name: "Full Bleed Product with Text Overlay",
    bestFor: ["lifestyle", "benefit", "curiosity"],
    bestFormats: ["square", "portrait", "story"],
    regions: {
      product:  { x: 0.5, y: 0.4, maxWidth: 0.85, maxHeight: 0.7, anchor: "center" },
      headline: { x: 0.5, y: 0.1, maxWidth: 0.8, anchor: "top-center" },
      subhead:  { x: 0.5, y: 0.82, maxWidth: 0.7, anchor: "top-center" },
      cta:      { x: 0.5, y: 0.92, maxWidth: 0.4, anchor: "center" },
      logo:     { x: 0.5, y: 0.05, maxWidth: 0.12, anchor: "top-center" },
    },
    textBehindProduct: true,
    backgroundDensity: "rich",
  },

  product_grid: {
    name: "Product Grid (Multiple Products)",
    bestFor: ["benefit", "promo"],
    bestFormats: ["square"],
    regions: {
      headline: { x: 0.5, y: 0.06, maxWidth: 0.85, anchor: "top-center" },
      product:  { x: 0.5, y: 0.48, maxWidth: 0.85, maxHeight: 0.55, anchor: "center" },
      subhead:  { x: 0.5, y: 0.82, maxWidth: 0.7, anchor: "top-center" },
      cta:      { x: 0.5, y: 0.93, maxWidth: 0.4, anchor: "center" },
      logo:     { x: 0.9, y: 0.05, maxWidth: 0.08, anchor: "top-right" },
    },
    textBehindProduct: false,
    backgroundDensity: "minimal",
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
      cta:      { x: 0.5, y: 0.78, maxWidth: 0.35, anchor: "center" },
      logo:     { x: 0.5, y: 0.06, maxWidth: 0.12, anchor: "top-center" },
    },
    textBehindProduct: false,
    backgroundDensity: "minimal",
  },

  bold_stat_hero: {
    name: "Bold Stat / Number Hero",
    bestFor: ["stat_driven", "social_proof", "promo"],
    bestFormats: ["square", "portrait"],
    regions: {
      headline: { x: 0.5, y: 0.3, maxWidth: 0.85, anchor: "center" },
      subhead:  { x: 0.5, y: 0.55, maxWidth: 0.7, anchor: "top-center" },
      product:  { x: 0.75, y: 0.82, maxWidth: 0.35, maxHeight: 0.3, anchor: "bottom-right" },
      cta:      { x: 0.25, y: 0.88, maxWidth: 0.35, anchor: "center" },
      logo:     { x: 0.08, y: 0.06, maxWidth: 0.1, anchor: "top-left" },
    },
    textBehindProduct: false,
    backgroundDensity: "minimal",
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
      cta:      { x: 0.5, y: 0.93, maxWidth: 0.35, anchor: "center" },
      logo:     { x: 0.9, y: 0.05, maxWidth: 0.08, anchor: "top-right" },
    },
    textBehindProduct: false,
    backgroundDensity: "minimal",
  },

  promo_banner: {
    name: "Promo Banner (Discount Dominant)",
    bestFor: ["promo"],
    bestFormats: ["square", "landscape", "story"],
    regions: {
      headline: { x: 0.5, y: 0.12, maxWidth: 0.85, anchor: "top-center" },
      product:  { x: 0.35, y: 0.55, maxWidth: 0.4, maxHeight: 0.45, anchor: "center" },
      subhead:  { x: 0.75, y: 0.5, maxWidth: 0.4, anchor: "center" },
      cta:      { x: 0.5, y: 0.9, maxWidth: 0.5, anchor: "center" },
      logo:     { x: 0.08, y: 0.06, maxWidth: 0.1, anchor: "top-left" },
    },
    textBehindProduct: false,
    backgroundDensity: "moderate",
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
      cta:      { x: 0.5, y: 0.88, maxWidth: 0.6, anchor: "center" },
    },
    textBehindProduct: false,
    backgroundDensity: "moderate",
  },

  landscape_hero: {
    name: "Landscape Hero (16:9 Optimized)",
    bestFor: ["benefit", "lifestyle", "comparison"],
    bestFormats: ["landscape"],
    regions: {
      product:  { x: 0.28, y: 0.5, maxWidth: 0.4, maxHeight: 0.8, anchor: "center" },
      headline: { x: 0.68, y: 0.2, maxWidth: 0.5, anchor: "top-center" },
      subhead:  { x: 0.68, y: 0.55, maxWidth: 0.45, anchor: "top-center" },
      cta:      { x: 0.68, y: 0.8, maxWidth: 0.3, anchor: "center" },
      logo:     { x: 0.92, y: 0.08, maxWidth: 0.08, anchor: "top-right" },
    },
    textBehindProduct: false,
    backgroundDensity: "minimal",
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
      cta:      { x: 0.5, y: 0.94, maxWidth: 0.35, anchor: "center" },
      logo:     { x: 0.08, y: 0.06, maxWidth: 0.1, anchor: "top-left" },
    },
    textBehindProduct: true,
    backgroundDensity: "rich",
  },

  before_after_split: {
    name: "Before/After Split (Comparison)",
    bestFor: ["comparison", "stat_driven"],
    bestFormats: ["square", "landscape"],
    regions: {
      headline: { x: 0.5, y: 0.08, maxWidth: 0.85, anchor: "top-center" },
      product:  { x: 0.7, y: 0.5, maxWidth: 0.4, maxHeight: 0.55, anchor: "center" },
      subhead:  { x: 0.25, y: 0.5, maxWidth: 0.35, anchor: "center" },
      cta:      { x: 0.5, y: 0.92, maxWidth: 0.4, anchor: "center" },
      logo:     { x: 0.9, y: 0.06, maxWidth: 0.08, anchor: "top-right" },
    },
    textBehindProduct: false,
    backgroundDensity: "minimal",
  },
};

/**
 * All template keys for iteration
 */
export const TEMPLATE_KEYS = Object.keys(LAYOUT_TEMPLATES);
