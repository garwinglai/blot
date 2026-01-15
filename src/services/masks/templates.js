/**
 * Layout Templates for Ad Generation
 * Defines mask patterns and text positions for each layout
 */

// Ad format dimensions
export const AD_FORMATS = {
  square: { width: 1024, height: 1024, label: "Square (1:1)" },
  portrait: { width: 1024, height: 1280, label: "Portrait (4:5)" },
  wide: { width: 1820, height: 1024, label: "Wide (16:9)" },
};

// Layout template definitions
export const LAYOUT_TEMPLATES = {
  "text-top-hero-bottom": {
    key: "text-top-hero-bottom",
    label: "Text Top, Hero Bottom",
    description: "Headline and subhead at top, visual interest at bottom",
    // Mask regions (as percentage of canvas)
    mask: {
      textZone: { y: 0, height: 0.35 }, // Black - top 35%
      heroZone: { y: 0.35, height: 0.65 }, // White - bottom 65%
    },
    // Text positions (percentages)
    positions: {
      headline: { x: 50, y: 12, align: "center" },
      subhead: { x: 50, y: 22, align: "center" },
      cta: { x: 50, y: 88, align: "center" },
      logo: { x: 90, y: 92, align: "right" },
    },
    promptHint: "dramatic visual focal point in lower two-thirds with bold depth and dimension, eye-catching composition",
  },

  "text-bottom-hero-top": {
    key: "text-bottom-hero-top",
    label: "Text Bottom, Hero Top",
    description: "Visual interest at top, text at bottom",
    mask: {
      heroZone: { y: 0, height: 0.65 }, // White - top 65%
      textZone: { y: 0.65, height: 0.35 }, // Black - bottom 35%
    },
    positions: {
      headline: { x: 50, y: 72, align: "center" },
      subhead: { x: 50, y: 82, align: "center" },
      cta: { x: 50, y: 92, align: "center" },
      logo: { x: 90, y: 8, align: "right" },
    },
    promptHint: "striking visual hero element in upper area with dynamic energy, bold and captivating composition",
  },

  "text-left-hero-right": {
    key: "text-left-hero-right",
    label: "Text Left, Hero Right",
    description: "Text on left side, visual on right",
    mask: {
      textZone: { x: 0, width: 0.4 }, // Black - left 40%
      heroZone: { x: 0.4, width: 0.6 }, // White - right 60%
    },
    positions: {
      headline: { x: 20, y: 35, align: "left" },
      subhead: { x: 20, y: 48, align: "left" },
      cta: { x: 20, y: 65, align: "left" },
      logo: { x: 20, y: 90, align: "left" },
    },
    promptHint: "bold visual content on right side with strong presence, dynamic asymmetrical composition",
  },

  "centered-minimal": {
    key: "centered-minimal",
    label: "Centered Minimal",
    description: "Centered text with artistic background",
    mask: {
      // All gray - subtle background everywhere
      fullCanvas: { color: 120 }, // Medium gray (was 80 - too dark/flat)
    },
    positions: {
      headline: { x: 50, y: 40, align: "center" },
      subhead: { x: 50, y: 52, align: "center" },
      cta: { x: 50, y: 68, align: "center" },
      logo: { x: 50, y: 88, align: "center" },
    },
    promptHint: "abstract artistic background with interesting texture and visual depth, NOT plain or boring, subtle but distinctive",
  },

  "bold-overlay": {
    key: "bold-overlay",
    label: "Bold Overlay",
    description: "Text band over visual background",
    mask: {
      topHero: { y: 0, height: 0.25 }, // White - top
      textBand: { y: 0.25, height: 0.35 }, // Black - middle band
      bottomHero: { y: 0.6, height: 0.4 }, // White - bottom
    },
    positions: {
      headline: { x: 50, y: 38, align: "center" },
      subhead: { x: 50, y: 50, align: "center" },
      cta: { x: 50, y: 85, align: "center" },
      logo: { x: 90, y: 8, align: "right" },
    },
    promptHint: "immersive full visual scene with dramatic elements, bold composition with visual interest throughout",
  },

  "full-bleed": {
    key: "full-bleed",
    label: "Full Bleed",
    description: "Text overlaid on full visual",
    mask: {
      // Full white with gradient vignette at edges
      fullCanvas: { color: 255 }, // White everywhere
      vignette: true,
    },
    positions: {
      headline: { x: 50, y: 45, align: "center" },
      subhead: { x: 50, y: 58, align: "center" },
      cta: { x: 50, y: 75, align: "center" },
      logo: { x: 90, y: 90, align: "right" },
    },
    promptHint: "cinematic full-frame visual with dramatic depth and lighting, immersive and impactful scene",
  },
};

// Get all template keys for selection
export const LAYOUT_OPTIONS = Object.values(LAYOUT_TEMPLATES).map((t) => ({
  key: t.key,
  label: t.label,
  description: t.description,
}));

// Get template by key
export function getTemplate(key) {
  return LAYOUT_TEMPLATES[key] || LAYOUT_TEMPLATES["text-top-hero-bottom"];
}

// Get format dimensions
export function getFormatDimensions(format) {
  return AD_FORMATS[format] || AD_FORMATS.square;
}
