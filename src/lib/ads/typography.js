/**
 * Typography System for Ad Generation V3
 * Curated fonts organized by personality with strict hierarchy rules
 */

// =============================================================================
// FONT LIBRARY - Organized by personality
// =============================================================================

export const FONT_LIBRARY = {
  bold_impact: [
    "Bebas Neue",
    "Oswald",
    "Anton",
    "Archivo Black",
  ],

  elegant_serif: [
    "Playfair Display",
    "Cormorant Garamond",
    "Libre Baskerville",
    "Bodoni Moda",
  ],

  modern_clean: [
    "Inter",
    "Montserrat",
    "Poppins",
    "DM Sans",
  ],

  friendly_rounded: [
    "Nunito",
    "Quicksand",
    "Varela Round",
    "Comfortaa",
  ],

  playful_quirky: [
    "Pacifico",
    "Lobster",
    "Righteous",
    "Fredoka",
  ],
};

// =============================================================================
// FONT PAIRINGS - Headline + Body combinations
// =============================================================================

export const FONT_PAIRINGS = {
  // Bold + Clean
  "bold-impact": { headline: "Bebas Neue", body: "Inter" },
  "bold-modern": { headline: "Anton", body: "Roboto" },
  "bold-oswald": { headline: "Oswald", body: "Open Sans" },

  // Elegant + Simple
  "elegant-classic": { headline: "Playfair Display", body: "Lato" },
  "elegant-refined": { headline: "Cormorant Garamond", body: "Montserrat" },
  "elegant-luxury": { headline: "Bodoni Moda", body: "DM Sans" },

  // Modern + Modern (weight contrast)
  "modern-montserrat": { headline: "Montserrat", headlineWeight: 900, body: "Montserrat", bodyWeight: 400 },
  "modern-poppins": { headline: "Poppins", headlineWeight: 700, body: "Poppins", bodyWeight: 300 },
  "modern-inter": { headline: "Inter", headlineWeight: 800, body: "Inter", bodyWeight: 400 },

  // Friendly + Friendly
  "friendly-nunito": { headline: "Nunito", headlineWeight: 800, body: "Nunito", bodyWeight: 400 },
  "friendly-quicksand": { headline: "Quicksand", headlineWeight: 700, body: "Quicksand", bodyWeight: 400 },

  // Playful
  "playful-pacifico": { headline: "Pacifico", body: "DM Sans" },
  "playful-lobster": { headline: "Lobster", body: "Open Sans" },
  "playful-righteous": { headline: "Righteous", body: "Fredoka" },
};

// =============================================================================
// TYPOGRAPHY TEMPLATES - Pre-configured style sets
// =============================================================================

export const TYPOGRAPHY_TEMPLATES = {
  bold_impact: {
    name: "Bold Impact",
    best_for: ["sporty", "confident", "energetic", "sales"],
    headline: {
      fontFamily: "Bebas Neue",
      fontWeight: 700,
      sizePercent: 12, // Increased from 10% for stronger hierarchy
      transform: "uppercase",
      letterSpacing: "-0.02em",
      lineHeight: 0.9,
    },
    subhead: {
      fontFamily: "Inter",
      fontWeight: 400,
      sizePercent: 3,
      transform: "none",
      letterSpacing: "0",
      lineHeight: 1.3,
    },
    cta: {
      fontFamily: "Inter",
      fontWeight: 600,
      sizePercent: 3, // Increased from 2.5%
      transform: "uppercase",
      letterSpacing: "0.05em",
      lineHeight: 1.2,
      style: "underline", // CTA styling: "plain", "underline", or "button"
    },
    alignment: "left",
  },

  elegant_serif: {
    name: "Elegant Serif",
    best_for: ["luxury", "premium", "sophisticated", "beauty"],
    headline: {
      fontFamily: "Playfair Display",
      fontWeight: 500,
      sizePercent: 10, // Increased from 8% for stronger hierarchy
      transform: "none",
      letterSpacing: "0",
      lineHeight: 1.0,
    },
    subhead: {
      fontFamily: "Lato",
      fontWeight: 300,
      sizePercent: 2.5,
      transform: "none",
      letterSpacing: "0.01em",
      lineHeight: 1.4,
    },
    cta: {
      fontFamily: "Lato",
      fontWeight: 500,
      sizePercent: 2.5, // Increased from 2%
      transform: "none",
      letterSpacing: "0.02em",
      lineHeight: 1.2,
      style: "underline", // Elegant underline
    },
    alignment: "center",
  },

  modern_minimal: {
    name: "Modern Minimal",
    best_for: ["tech", "saas", "clean", "minimal"],
    headline: {
      fontFamily: "Inter",
      fontWeight: 700,
      sizePercent: 9, // Increased from 7% for stronger hierarchy
      transform: "none",
      letterSpacing: "-0.01em",
      lineHeight: 1.0,
    },
    subhead: {
      fontFamily: "Inter",
      fontWeight: 400,
      sizePercent: 2.5,
      transform: "none",
      letterSpacing: "0",
      lineHeight: 1.4,
    },
    cta: {
      fontFamily: "Inter",
      fontWeight: 500,
      sizePercent: 2.5, // Increased from 2%
      transform: "none",
      letterSpacing: "0",
      lineHeight: 1.2,
      style: "underline", // Clean underline for minimal style
    },
    alignment: "left",
  },

  friendly_rounded: {
    name: "Friendly Rounded",
    best_for: ["approachable", "casual", "fun", "family"],
    headline: {
      fontFamily: "Nunito",
      fontWeight: 800,
      sizePercent: 11, // Increased from 9% for stronger hierarchy
      transform: "none",
      letterSpacing: "0",
      lineHeight: 0.95,
    },
    subhead: {
      fontFamily: "Nunito",
      fontWeight: 400,
      sizePercent: 3,
      transform: "none",
      letterSpacing: "0",
      lineHeight: 1.3,
    },
    cta: {
      fontFamily: "Nunito",
      fontWeight: 600,
      sizePercent: 3, // Increased from 2.5%
      transform: "none",
      letterSpacing: "0",
      lineHeight: 1.2,
      style: "button", // Friendly button style
    },
    alignment: "center",
  },

  editorial_statement: {
    name: "Editorial Statement",
    best_for: ["message-driven", "awareness", "brand campaign"],
    headline: {
      fontFamily: "Cormorant Garamond",
      fontWeight: 600,
      sizePercent: 9,
      transform: "none",
      letterSpacing: "0",
      lineHeight: 0.95,
    },
    subhead: {
      fontFamily: "DM Sans",
      fontWeight: 400,
      sizePercent: 2,
      transform: "none",
      letterSpacing: "0",
      lineHeight: 1.4,
    },
    cta: {
      fontFamily: "DM Sans",
      fontWeight: 500,
      sizePercent: 2,
      transform: "none",
      letterSpacing: "0.02em",
      lineHeight: 1.2,
    },
    alignment: "left",
  },

  playful_fun: {
    name: "Playful Fun",
    best_for: ["youthful", "creative", "entertainment"],
    headline: {
      fontFamily: "Righteous",
      fontWeight: 400,
      sizePercent: 9,
      transform: "none",
      letterSpacing: "0",
      lineHeight: 0.95,
    },
    subhead: {
      fontFamily: "Fredoka",
      fontWeight: 400,
      sizePercent: 3,
      transform: "none",
      letterSpacing: "0",
      lineHeight: 1.3,
    },
    cta: {
      fontFamily: "Fredoka",
      fontWeight: 500,
      sizePercent: 2.5,
      transform: "none",
      letterSpacing: "0",
      lineHeight: 1.2,
    },
    alignment: "center",
  },
};

// =============================================================================
// BRAND PERSONALITY TO TYPOGRAPHY MAPPING
// =============================================================================

export const PERSONALITY_TO_TYPOGRAPHY = {
  // Bold personalities
  bold: "bold_impact",
  confident: "bold_impact",
  sporty: "bold_impact",
  energetic: "bold_impact",
  powerful: "bold_impact",

  // Elegant personalities
  elegant: "elegant_serif",
  luxury: "elegant_serif",
  sophisticated: "elegant_serif",
  premium: "elegant_serif",
  refined: "elegant_serif",

  // Modern personalities
  modern: "modern_minimal",
  minimal: "modern_minimal",
  tech: "modern_minimal",
  professional: "modern_minimal",
  clean: "modern_minimal",

  // Friendly personalities
  friendly: "friendly_rounded",
  approachable: "friendly_rounded",
  warm: "friendly_rounded",
  casual: "friendly_rounded",
  welcoming: "friendly_rounded",

  // Playful personalities
  playful: "playful_fun",
  fun: "playful_fun",
  youthful: "playful_fun",
  creative: "playful_fun",
  quirky: "playful_fun",

  // Editorial/statement
  editorial: "editorial_statement",
  thoughtful: "editorial_statement",
  intellectual: "editorial_statement",
};

// =============================================================================
// HELPER FUNCTIONS
// =============================================================================

/**
 * Get typography template based on brand personality/voice
 * @param {string[]} brandVoice - Array of brand voice traits
 * @returns {Object} Typography template
 */
export function getTypographyForBrand(brandVoice = []) {
  // Try to match first trait
  for (const trait of brandVoice) {
    const normalizedTrait = trait.toLowerCase().trim();
    const templateKey = PERSONALITY_TO_TYPOGRAPHY[normalizedTrait];
    if (templateKey && TYPOGRAPHY_TEMPLATES[templateKey]) {
      return TYPOGRAPHY_TEMPLATES[templateKey];
    }
  }

  // Default to modern minimal
  return TYPOGRAPHY_TEMPLATES.modern_minimal;
}

/**
 * Calculate actual pixel sizes from template percentages
 * @param {Object} template - Typography template
 * @param {number} canvasHeight - Canvas height in pixels
 * @returns {Object} Styles with pixel values
 */
export function calculateTypographySizes(template, canvasHeight) {
  return {
    headline: {
      ...template.headline,
      fontSize: Math.round((template.headline.sizePercent / 100) * canvasHeight),
    },
    subhead: {
      ...template.subhead,
      fontSize: Math.round((template.subhead.sizePercent / 100) * canvasHeight),
    },
    cta: {
      ...template.cta,
      fontSize: Math.round((template.cta.sizePercent / 100) * canvasHeight),
    },
    alignment: template.alignment,
  };
}

/**
 * Get text color based on background luminance
 * @param {number} backgroundLuminance - 0-1 luminance value
 * @param {Object} brandColors - Brand color palette
 * @returns {Object} Text colors for primary/secondary/accent
 */
export function getTextColors(backgroundLuminance, brandColors = {}) {
  const isDark = backgroundLuminance < 0.5;

  return {
    primary: isDark ? "#FFFFFF" : "#1A1A1A",
    secondary: isDark ? "rgba(255,255,255,0.8)" : "rgba(0,0,0,0.7)",
    accent: brandColors.accent || (isDark ? "#FFFFFF" : "#1A1A1A"),
  };
}

/**
 * Format headline text with proper line breaks
 * @param {string} headline - Raw headline text
 * @param {number} maxWordsPerLine - Maximum words per line (2-4)
 * @returns {string} Headline with \n line breaks
 */
export function formatHeadlineWithBreaks(headline, maxWordsPerLine = 3) {
  // If already has line breaks, respect them
  if (headline.includes("\n")) {
    return headline;
  }

  const words = headline.split(/\s+/);

  // Short headlines don't need breaks
  if (words.length <= maxWordsPerLine) {
    return headline;
  }

  // Split into lines of roughly equal length
  const lines = [];
  let currentLine = [];

  for (const word of words) {
    currentLine.push(word);
    if (currentLine.length >= maxWordsPerLine) {
      lines.push(currentLine.join(" "));
      currentLine = [];
    }
  }

  // Add remaining words
  if (currentLine.length > 0) {
    lines.push(currentLine.join(" "));
  }

  return lines.join("\n");
}

// Export template keys for UI selection
export const TYPOGRAPHY_TEMPLATE_OPTIONS = Object.entries(TYPOGRAPHY_TEMPLATES).map(
  ([key, template]) => ({
    key,
    name: template.name,
    best_for: template.best_for,
  })
);
