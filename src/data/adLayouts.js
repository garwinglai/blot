/**
 * Ad Layout Configuration
 * Combines layout templates with text styles and prompt building
 */

import { LAYOUT_TEMPLATES, AD_FORMATS, getTemplate, getFormatDimensions } from "@/services/masks/templates.js";
import { getFontsForPersonality } from "@/lib/fonts.js";
import { hexToSemanticColor, getLuminance } from "@/utils/colorName.js";

// Re-export for convenience
export { LAYOUT_TEMPLATES, AD_FORMATS, getTemplate, getFormatDimensions };

// Format options for UI
export const FORMAT_OPTIONS = [
  { key: "square", label: "Square", description: "1:1 - Instagram, Facebook" },
  { key: "portrait", label: "Portrait", description: "4:5 - Instagram feed" },
  { key: "wide", label: "Wide", description: "16:9 - YouTube, LinkedIn" },
];

// Default text styles per element type - BIGGER for visual impact
export const TEXT_STYLES = {
  headline: {
    fontSize: 72, // Was 48 - much more visible now
    fontWeight: 700,
    fontFamily: "Inter",
    fill: "#ffffff",
    align: "center",
    shadowColor: "rgba(0,0,0,0.6)",
    shadowBlur: 8,
    shadowOffsetX: 0,
    shadowOffsetY: 4,
  },
  subhead: {
    fontSize: 32, // Was 24
    fontWeight: 400,
    fontFamily: "Inter",
    fill: "#ffffff",
    align: "center",
    shadowColor: "rgba(0,0,0,0.4)",
    shadowBlur: 4,
    shadowOffsetX: 0,
    shadowOffsetY: 2,
  },
  cta: {
    fontSize: 28, // Was 20
    fontWeight: 600,
    fontFamily: "Inter",
    fill: "#ffffff",
    align: "center",
    shadowColor: "rgba(0,0,0,0.4)",
    shadowBlur: 4,
    shadowOffsetX: 0,
    shadowOffsetY: 2,
  },
};

// Brand voice to visual style mapping for prompts
const VOICE_TO_STYLE = {
  playful: "fun whimsical style, bouncy shapes, confetti elements, energetic",
  professional: "clean geometric patterns, sophisticated depth, refined",
  bold: "dramatic high contrast, striking angular shapes, powerful",
  friendly: "warm soft curves, inviting organic shapes, approachable",
  luxurious: "rich textures, gold accents, marble patterns, opulent",
  innovative: "futuristic neon glow, tech-inspired geometry, cutting-edge",
  trustworthy: "solid balanced composition, grounded earthy tones, reliable",
  creative: "artistic brush strokes, hand-painted texture, expressive",
  casual: "relaxed organic shapes, soft gradients, easygoing",
  sophisticated: "elegant lines, subtle textures, refined aesthetics",
};

// Art style options for variety when visual direction is weak
const ART_STYLES = [
  "abstract geometric art with bold shapes",
  "fluid gradient mesh with flowing colors",
  "70s retro wavy patterns with warm tones",
  "hand-sketched illustration style with texture",
  "bold graphic design with strong contrast",
  "paper cutout collage aesthetic",
  "watercolor wash background with soft edges",
  "memphis design with playful floating shapes",
  "organic flowing curves and natural forms",
  "minimalist composition with subtle texture",
];

/**
 * Build text styles from brand kit and font personality
 * @param {Object} brandKit - Brand kit data
 * @param {string} fontPersonality - Font personality key like "retro-funky"
 * @returns {Object} Text styles with brand customizations
 */
export function buildTextStyles(brandKit, fontPersonality = "modern-clean") {
  const styles = JSON.parse(JSON.stringify(TEXT_STYLES)); // Deep clone

  // 1. Apply font personality FIRST (from Claude's suggestion)
  const fonts = getFontsForPersonality(fontPersonality);
  styles.headline.fontFamily = fonts.heading;
  styles.subhead.fontFamily = fonts.body;
  styles.cta.fontFamily = fonts.body;

  // 2. Safely get typography_styles from brand kit (can override personality)
  const typographyStyles = Array.isArray(brandKit?.typography_styles) ? brandKit.typography_styles : [];
  const headingFont = typographyStyles.find((t) => t.role === "heading");
  const bodyFont = typographyStyles.find((t) => t.role === "body");

  // Override with brand kit fonts if they exist
  if (headingFont?.family) {
    styles.headline.fontFamily = headingFont.family;
    if (headingFont.weight) styles.headline.fontWeight = headingFont.weight;
  }

  if (bodyFont?.family) {
    styles.subhead.fontFamily = bodyFont.family;
    styles.cta.fontFamily = bodyFont.family;
    if (bodyFont.weight) styles.subhead.fontWeight = bodyFont.weight;
  }

  // 3. Apply brand colors intelligently
  const brandColors = Array.isArray(brandKit?.brand_colors) ? brandKit.brand_colors : [];

  const primaryColor = brandColors.find((c) => c.role === "primary");
  const accentColor = brandColors.find((c) => c.role === "accent");

  // Use accent for CTA if available and visible
  if (accentColor?.hex) {
    const luminance = getLuminance(accentColor.hex);
    // Only use if it's not too dark (would be invisible on dark backgrounds)
    if (luminance > 0.3) {
      styles.cta.fill = accentColor.hex;
    }
  }

  // Use primary for CTA if no accent (but accent takes priority)
  if (!accentColor?.hex && primaryColor?.hex) {
    const luminance = getLuminance(primaryColor.hex);
    if (luminance > 0.3) {
      styles.cta.fill = primaryColor.hex;
    }
  }

  return styles;
}

/**
 * Build image generation prompt with semantic colors and brand voice
 * @param {Object} options - Generation options
 * @returns {string} Complete prompt for image generation
 */
export function buildGenerationPrompt({
  visualDirection,
  brandColors = [],
  layoutKey,
  format,
  brandVoice = [],
}) {
  const template = getTemplate(layoutKey);
  const parts = [];

  // 1. Visual direction from Claude (if creative/long enough)
  if (visualDirection && visualDirection.length > 40) {
    parts.push(visualDirection);
  }

  // 2. Brand colors as SEMANTIC descriptions (not hex codes!)
  if (brandColors.length > 0) {
    const colorDescriptions = brandColors
      .slice(0, 3)
      .map((c) => hexToSemanticColor(c.hex))
      .filter(Boolean)
      .join(" and ");

    if (colorDescriptions) {
      parts.push(`color palette of ${colorDescriptions}`);
    }
  }

  // 3. Brand voice to visual style (if available)
  if (brandVoice?.length > 0) {
    const topTrait = brandVoice[0]?.trait?.toLowerCase();
    const styleHint = VOICE_TO_STYLE[topTrait];
    if (styleHint) {
      parts.push(styleHint);
    }
  }

  // 4. Add random art style for variety if visual direction is weak
  if (!visualDirection || visualDirection.length < 40) {
    const randomStyle = ART_STYLES[Math.floor(Math.random() * ART_STYLES.length)];
    parts.push(randomStyle);
  }

  // 5. Abstract/artistic modifiers - CRITICAL to avoid product photos
  parts.push("abstract artistic background, stylized graphic design, NOT a product photo, NOT realistic");

  // 6. Layout-specific hints
  if (template.promptHint) {
    parts.push(template.promptHint);
  }

  // Combine with commas
  const mainPrompt = parts.join(", ");

  // Enhanced negative prompt - explicitly reject boring/literal aesthetics
  const negativePrompt =
    "--no text, letters, words, logos, watermarks, realistic photo, stock photo, product photography, corporate office, Microsoft Teams background, Zoom background, boring, plain, generic, amateur, blurry, low quality, clip art";

  return `${mainPrompt}\n\n${negativePrompt}`;
}

/**
 * Calculate pixel positions from percentage positions
 * @param {Object} positions - Position config with percentages
 * @param {number} width - Canvas width
 * @param {number} height - Canvas height
 * @returns {Object} Positions in pixels
 */
export function calculatePixelPositions(positions, width, height) {
  const result = {};

  for (const [key, pos] of Object.entries(positions)) {
    result[key] = {
      x: Math.round((pos.x / 100) * width),
      y: Math.round((pos.y / 100) * height),
      align: pos.align || "center",
    };
  }

  return result;
}

/**
 * Build layer configuration for a generated ad
 * @param {Object} options - Layer options
 * @returns {Array} Layer configuration array
 */
export function buildLayerConfig({
  backgroundUrl,
  headline,
  subhead,
  cta,
  logoUrl,
  layoutKey,
  format,
  brandKit,
  fontPersonality = "modern-clean",
}) {
  const template = getTemplate(layoutKey);
  const { width, height } = getFormatDimensions(format);
  const positions = calculatePixelPositions(template.positions, width, height);
  const styles = buildTextStyles(brandKit, fontPersonality);

  const layers = [];

  // Background layer (always first, locked)
  layers.push({
    type: "image",
    name: "Background",
    src: backgroundUrl,
    z: 0,
    locked: true,
    x: 0,
    y: 0,
    width,
    height,
  });

  // Headline
  if (headline) {
    layers.push({
      type: "text",
      name: "Headline",
      content: headline,
      z: 1,
      ...positions.headline,
      style: styles.headline,
    });
  }

  // Subhead
  if (subhead) {
    layers.push({
      type: "text",
      name: "Subhead",
      content: subhead,
      z: 2,
      ...positions.subhead,
      style: styles.subhead,
    });
  }

  // CTA
  if (cta) {
    layers.push({
      type: "text",
      name: "CTA",
      content: cta,
      z: 3,
      ...positions.cta,
      style: styles.cta,
    });
  }

  // Logo
  if (logoUrl) {
    layers.push({
      type: "image",
      name: "Logo",
      src: logoUrl,
      z: 4,
      ...positions.logo,
      // Logo sizing - small by default
      width: Math.round(width * 0.1),
      height: "auto",
    });
  }

  return layers;
}
