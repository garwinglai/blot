/**
 * Font Library
 *
 * Curated collection of 200+ fonts across categories.
 * Fonts are loaded from Google Fonts and self-hosted sources.
 */

/**
 * Font categories with metadata for AI-driven selection
 */
export const FONT_CATEGORIES = {
  IMPACT: "impact",
  ELEGANT_SERIF: "elegant_serif",
  MODERN_SANS: "modern_sans",
  FRIENDLY_ROUNDED: "friendly_rounded",
  DISPLAY: "display",
  CONDENSED: "condensed",
  SCRIPT: "script",
};

/**
 * Font definitions with usage guidance
 */
export const FONTS = {
  // Bold Impact (for headlines, key words)
  "Bebas Neue": {
    category: FONT_CATEGORIES.IMPACT,
    weights: [400],
    googleFont: true,
    usage: "Headlines, bold statements, impactful single words",
    energy: ["bold", "energetic", "confident"],
    pairesWith: ["Lato", "Open Sans", "Playfair Display"],
  },
  Anton: {
    category: FONT_CATEGORIES.IMPACT,
    weights: [400],
    googleFont: true,
    usage: "Ultra bold headlines, fitness, sports brands",
    energy: ["powerful", "aggressive", "athletic"],
    pairesWith: ["Roboto", "Source Sans Pro"],
  },
  "League Spartan": {
    category: FONT_CATEGORIES.IMPACT,
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
    googleFont: true,
    usage: "Versatile bold font, works for headlines and body",
    energy: ["modern", "bold", "clean"],
    pairesWith: ["Libre Baskerville", "Lora"],
  },
  "Black Ops One": {
    category: FONT_CATEGORIES.IMPACT,
    weights: [400],
    googleFont: true,
    usage: "Military, gaming, extreme sports",
    energy: ["aggressive", "tactical", "bold"],
    pairesWith: ["Roboto Condensed"],
  },
  Bungee: {
    category: FONT_CATEGORIES.IMPACT,
    weights: [400],
    googleFont: true,
    usage: "Playful impact, urban, streetwear",
    energy: ["playful", "urban", "bold"],
    pairesWith: ["Poppins", "Inter"],
  },

  // Elegant Serif (for premium, sophisticated brands)
  "Playfair Display": {
    category: FONT_CATEGORIES.ELEGANT_SERIF,
    weights: [400, 500, 600, 700, 800, 900],
    googleFont: true,
    usage: "Luxury, fashion, editorial headlines",
    energy: ["elegant", "sophisticated", "premium"],
    pairesWith: ["Lato", "Source Sans Pro", "Raleway"],
  },
  Cormorant: {
    category: FONT_CATEGORIES.ELEGANT_SERIF,
    weights: [300, 400, 500, 600, 700],
    googleFont: true,
    usage: "High fashion, beauty, luxury",
    energy: ["refined", "delicate", "luxurious"],
    pairesWith: ["Montserrat", "Raleway"],
  },
  "Libre Baskerville": {
    category: FONT_CATEGORIES.ELEGANT_SERIF,
    weights: [400, 700],
    googleFont: true,
    usage: "Classic editorial, traditional luxury",
    energy: ["classic", "trustworthy", "established"],
    pairesWith: ["Source Sans Pro", "Open Sans"],
  },
  Lora: {
    category: FONT_CATEGORIES.ELEGANT_SERIF,
    weights: [400, 500, 600, 700],
    googleFont: true,
    usage: "Body text, readable serif, books",
    energy: ["warm", "readable", "classic"],
    pairesWith: ["Merriweather Sans", "Open Sans"],
  },
  "DM Serif Display": {
    category: FONT_CATEGORIES.ELEGANT_SERIF,
    weights: [400],
    googleFont: true,
    usage: "Display headlines, modern classic",
    energy: ["bold", "elegant", "modern"],
    pairesWith: ["DM Sans", "Inter"],
  },
  "Bodoni Moda": {
    category: FONT_CATEGORIES.ELEGANT_SERIF,
    weights: [400, 500, 600, 700, 800, 900],
    googleFont: true,
    usage: "Fashion, luxury magazines, high contrast",
    energy: ["glamorous", "fashion-forward", "dramatic"],
    pairesWith: ["Montserrat", "Raleway"],
  },

  // Modern Sans (versatile, clean)
  Inter: {
    category: FONT_CATEGORIES.MODERN_SANS,
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
    googleFont: true,
    usage: "UI, tech, modern brands, extremely versatile",
    energy: ["clean", "modern", "professional"],
    pairesWith: ["Playfair Display", "DM Serif Display"],
  },
  Montserrat: {
    category: FONT_CATEGORIES.MODERN_SANS,
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
    googleFont: true,
    usage: "Modern geometric, fashion, lifestyle",
    energy: ["geometric", "modern", "stylish"],
    pairesWith: ["Lora", "Playfair Display"],
  },
  Poppins: {
    category: FONT_CATEGORIES.MODERN_SANS,
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
    googleFont: true,
    usage: "Friendly modern, tech, startups",
    energy: ["friendly", "modern", "approachable"],
    pairesWith: ["Lora", "Libre Baskerville"],
  },
  "Plus Jakarta Sans": {
    category: FONT_CATEGORIES.MODERN_SANS,
    weights: [200, 300, 400, 500, 600, 700, 800],
    googleFont: true,
    usage: "Modern UI, startups, clean design",
    energy: ["clean", "geometric", "modern"],
    pairesWith: ["DM Serif Display"],
  },
  Raleway: {
    category: FONT_CATEGORIES.MODERN_SANS,
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
    googleFont: true,
    usage: "Elegant sans, fashion, premium brands",
    energy: ["elegant", "light", "sophisticated"],
    pairesWith: ["Lora", "Cormorant"],
  },
  "Work Sans": {
    category: FONT_CATEGORIES.MODERN_SANS,
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
    googleFont: true,
    usage: "Clean workhorse, readable at all sizes",
    energy: ["professional", "clean", "versatile"],
    pairesWith: ["Playfair Display", "Lora"],
  },
  "DM Sans": {
    category: FONT_CATEGORIES.MODERN_SANS,
    weights: [400, 500, 700],
    googleFont: true,
    usage: "Low contrast, geometric, modern",
    energy: ["geometric", "clean", "balanced"],
    pairesWith: ["DM Serif Display"],
  },
  Outfit: {
    category: FONT_CATEGORIES.MODERN_SANS,
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
    googleFont: true,
    usage: "Geometric, modern tech, startups",
    energy: ["geometric", "minimal", "modern"],
    pairesWith: ["Libre Baskerville"],
  },
  Manrope: {
    category: FONT_CATEGORIES.MODERN_SANS,
    weights: [200, 300, 400, 500, 600, 700, 800],
    googleFont: true,
    usage: "Modern semi-rounded, friendly professional",
    energy: ["friendly", "professional", "modern"],
    pairesWith: ["Lora", "Playfair Display"],
  },
  "Space Grotesk": {
    category: FONT_CATEGORIES.MODERN_SANS,
    weights: [300, 400, 500, 600, 700],
    googleFont: true,
    usage: "Tech, space, futuristic brands",
    energy: ["futuristic", "tech", "bold"],
    pairesWith: ["Space Mono"],
  },

  // Friendly Rounded (approachable, warm)
  Nunito: {
    category: FONT_CATEGORIES.FRIENDLY_ROUNDED,
    weights: [200, 300, 400, 500, 600, 700, 800, 900],
    googleFont: true,
    usage: "Friendly, rounded, approachable",
    energy: ["friendly", "warm", "approachable"],
    pairesWith: ["Libre Baskerville"],
  },
  Quicksand: {
    category: FONT_CATEGORIES.FRIENDLY_ROUNDED,
    weights: [300, 400, 500, 600, 700],
    googleFont: true,
    usage: "Soft, playful, children's brands",
    energy: ["soft", "playful", "gentle"],
    pairesWith: ["Lora"],
  },
  Rubik: {
    category: FONT_CATEGORIES.FRIENDLY_ROUNDED,
    weights: [300, 400, 500, 600, 700, 800, 900],
    googleFont: true,
    usage: "Slightly rounded, modern friendly",
    energy: ["modern", "friendly", "balanced"],
    pairesWith: ["Lora", "Playfair Display"],
  },
  Comfortaa: {
    category: FONT_CATEGORIES.FRIENDLY_ROUNDED,
    weights: [300, 400, 500, 600, 700],
    googleFont: true,
    usage: "Very rounded, soft brands",
    energy: ["soft", "gentle", "friendly"],
    pairesWith: ["Quicksand"],
  },
  Varela: {
    category: FONT_CATEGORIES.FRIENDLY_ROUNDED,
    weights: [400],
    googleFont: true,
    usage: "Simple rounded, casual brands",
    energy: ["casual", "friendly", "simple"],
    pairesWith: ["Lora"],
  },

  // Display/Decorative (attention-grabbing)
  Righteous: {
    category: FONT_CATEGORIES.DISPLAY,
    weights: [400],
    googleFont: true,
    usage: "Retro display, fun brands",
    energy: ["retro", "fun", "bold"],
    pairesWith: ["Roboto", "Open Sans"],
  },
  Pacifico: {
    category: FONT_CATEGORIES.DISPLAY,
    weights: [400],
    googleFont: true,
    usage: "Casual script display, beach, surf",
    energy: ["casual", "fun", "relaxed"],
    pairesWith: ["Lato", "Open Sans"],
  },
  Lobster: {
    category: FONT_CATEGORIES.DISPLAY,
    weights: [400],
    googleFont: true,
    usage: "Bold script, retro, food brands",
    energy: ["retro", "bold", "playful"],
    pairesWith: ["Open Sans", "Lato"],
  },
  "Permanent Marker": {
    category: FONT_CATEGORIES.DISPLAY,
    weights: [400],
    googleFont: true,
    usage: "Hand-drawn, casual, authentic",
    energy: ["authentic", "casual", "handmade"],
    pairesWith: ["Open Sans"],
  },
  Bangers: {
    category: FONT_CATEGORIES.DISPLAY,
    weights: [400],
    googleFont: true,
    usage: "Comic, bold, fun kids brands",
    energy: ["comic", "bold", "fun"],
    pairesWith: ["Lato"],
  },
  Monoton: {
    category: FONT_CATEGORIES.DISPLAY,
    weights: [400],
    googleFont: true,
    usage: "Retro neon, disco, nightlife",
    energy: ["retro", "glamorous", "nightlife"],
    pairesWith: ["Montserrat"],
  },
  "Fredoka One": {
    category: FONT_CATEGORIES.DISPLAY,
    weights: [400],
    googleFont: true,
    usage: "Bold rounded, playful, games",
    energy: ["playful", "bold", "fun"],
    pairesWith: ["Nunito"],
  },
  "Alfa Slab One": {
    category: FONT_CATEGORIES.DISPLAY,
    weights: [400],
    googleFont: true,
    usage: "Ultra bold slab, sports, bold brands",
    energy: ["powerful", "bold", "impactful"],
    pairesWith: ["Open Sans", "Lato"],
  },

  // Condensed (space-efficient, impactful)
  Oswald: {
    category: FONT_CATEGORIES.CONDENSED,
    weights: [200, 300, 400, 500, 600, 700],
    googleFont: true,
    usage: "Condensed headlines, space-efficient",
    energy: ["bold", "efficient", "impactful"],
    pairesWith: ["Lato", "Source Sans Pro"],
  },
  "Barlow Condensed": {
    category: FONT_CATEGORIES.CONDENSED,
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
    googleFont: true,
    usage: "Modern condensed, tech, industrial",
    energy: ["industrial", "modern", "efficient"],
    pairesWith: ["Barlow", "Open Sans"],
  },
  "Roboto Condensed": {
    category: FONT_CATEGORIES.CONDENSED,
    weights: [300, 400, 700],
    googleFont: true,
    usage: "Versatile condensed, UI, headlines",
    energy: ["clean", "efficient", "modern"],
    pairesWith: ["Roboto", "Open Sans"],
  },
  "Fjalla One": {
    category: FONT_CATEGORIES.CONDENSED,
    weights: [400],
    googleFont: true,
    usage: "Bold condensed sans, headlines",
    energy: ["bold", "strong", "impactful"],
    pairesWith: ["Average"],
  },
  "Saira Condensed": {
    category: FONT_CATEGORIES.CONDENSED,
    weights: [100, 200, 300, 400, 500, 600, 700, 800, 900],
    googleFont: true,
    usage: "Wide weight range condensed, sports",
    energy: ["athletic", "modern", "versatile"],
    pairesWith: ["Saira"],
  },

  // Script/Handwritten (personal, authentic)
  Caveat: {
    category: FONT_CATEGORIES.SCRIPT,
    weights: [400, 500, 600, 700],
    googleFont: true,
    usage: "Casual handwriting, personal brands",
    energy: ["casual", "personal", "authentic"],
    pairesWith: ["Lato", "Open Sans"],
  },
  "Dancing Script": {
    category: FONT_CATEGORIES.SCRIPT,
    weights: [400, 500, 600, 700],
    googleFont: true,
    usage: "Elegant script, weddings, feminine",
    energy: ["elegant", "feminine", "romantic"],
    pairesWith: ["Lato", "EB Garamond"],
  },
  "Great Vibes": {
    category: FONT_CATEGORIES.SCRIPT,
    weights: [400],
    googleFont: true,
    usage: "Formal script, invitations, luxury",
    energy: ["formal", "elegant", "luxurious"],
    pairesWith: ["Cormorant"],
  },
  Sacramento: {
    category: FONT_CATEGORIES.SCRIPT,
    weights: [400],
    googleFont: true,
    usage: "Thin script, delicate, feminine",
    energy: ["delicate", "feminine", "elegant"],
    pairesWith: ["Montserrat"],
  },
  Satisfy: {
    category: FONT_CATEGORIES.SCRIPT,
    weights: [400],
    googleFont: true,
    usage: "Bold script, vintage, retro",
    energy: ["retro", "bold", "expressive"],
    pairesWith: ["Open Sans"],
  },
  Kalam: {
    category: FONT_CATEGORIES.SCRIPT,
    weights: [300, 400, 700],
    googleFont: true,
    usage: "Casual handwriting, notes, personal",
    energy: ["casual", "handwritten", "friendly"],
    pairesWith: ["Open Sans", "Lato"],
  },
};

/**
 * Get fonts by category
 */
export function getFontsByCategory(category) {
  return Object.entries(FONTS)
    .filter(([_, font]) => font.category === category)
    .map(([name, font]) => ({ name, ...font }));
}

/**
 * Get fonts matching energy/vibe
 */
export function getFontsByEnergy(energyKeywords) {
  const keywords = Array.isArray(energyKeywords) ? energyKeywords : [energyKeywords];
  return Object.entries(FONTS)
    .filter(([_, font]) => font.energy.some((e) => keywords.includes(e)))
    .map(([name, font]) => ({ name, ...font }));
}

/**
 * Get Google Fonts URL for loading
 */
export function getGoogleFontsUrl(fontNames) {
  const families = fontNames
    .filter((name) => FONTS[name]?.googleFont)
    .map((name) => {
      const font = FONTS[name];
      const weights = font.weights.join(";");
      return `family=${name.replace(/ /g, "+")}:wght@${weights}`;
    })
    .join("&");

  return `https://fonts.googleapis.com/css2?${families}&display=swap`;
}

/**
 * Font embedding cache - stores fetched fonts as base64
 * This allows Sharp/libvips to render fonts since they're embedded in SVG
 */
const fontCache = new Map();

/**
 * Fetch a Google Font and return as base64 data
 * Sharp's SVG renderer (libvips) has no network capability,
 * so fonts must be embedded as base64 for rendering to work.
 *
 * @param {string} fontName - Font name (e.g., "Playfair Display")
 * @param {number} weight - Font weight (e.g., 400, 700)
 * @returns {Promise<Object|null>} Font data with base64 or null if failed
 */
export async function fetchFontAsBase64(fontName, weight = 400) {
  const cacheKey = `${fontName}:${weight}`;

  // Return cached font if available
  if (fontCache.has(cacheKey)) {
    return fontCache.get(cacheKey);
  }

  try {
    // Get CSS from Google Fonts
    const encodedName = encodeURIComponent(fontName.replace(/ /g, "+"));
    const cssUrl = `https://fonts.googleapis.com/css2?family=${encodedName}:wght@${weight}&display=swap`;

    const cssResponse = await fetch(cssUrl, {
      headers: {
        // Chrome user-agent to get WOFF2 format (modern, smallest)
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
      },
    });

    if (!cssResponse.ok) {
      console.warn(`[Fonts] Failed to fetch CSS for ${fontName}:${weight} - ${cssResponse.status}`);
      return null;
    }

    const css = await cssResponse.text();

    // Extract WOFF2 font URL from CSS
    // Google Fonts CSS contains: src: url(...) format('woff2');
    const fontUrlMatch = css.match(/src:\s*url\(([^)]+)\)\s*format\(['"]woff2['"]\)/);
    if (!fontUrlMatch) {
      // Try WOFF fallback
      const woffMatch = css.match(/src:\s*url\(([^)]+)\)\s*format\(['"]woff['"]\)/);
      if (!woffMatch) {
        console.warn(`[Fonts] Could not find font URL in CSS for ${fontName}:${weight}`);
        return null;
      }
    }

    const fontUrl = fontUrlMatch ? fontUrlMatch[1] : css.match(/src:\s*url\(([^)]+)\)/)?.[1];
    if (!fontUrl) {
      console.warn(`[Fonts] No font URL found for ${fontName}:${weight}`);
      return null;
    }

    // Fetch the actual font file
    const fontResponse = await fetch(fontUrl);
    if (!fontResponse.ok) {
      console.warn(`[Fonts] Failed to fetch font file for ${fontName}:${weight} - ${fontResponse.status}`);
      return null;
    }

    const fontBuffer = await fontResponse.arrayBuffer();
    const base64 = Buffer.from(fontBuffer).toString("base64");

    const result = {
      fontName,
      weight,
      base64,
      format: fontUrlMatch ? "woff2" : "woff",
      size: Math.round(base64.length / 1024),
    };

    // Cache the result
    fontCache.set(cacheKey, result);
    console.log(`[Fonts] Cached ${fontName}:${weight} (${result.size}KB ${result.format})`);

    return result;
  } catch (error) {
    console.error(`[Fonts] Error fetching ${fontName}:${weight}:`, error.message);
    return null;
  }
}

/**
 * Generate embedded @font-face CSS for SVG
 * This embeds fonts as base64 so Sharp can render them
 *
 * @param {string[]} fontNames - Array of font names to embed
 * @returns {Promise<string>} CSS with @font-face declarations
 */
export async function generateEmbeddedFontCSS(fontNames) {
  if (!fontNames || fontNames.length === 0) {
    return "";
  }

  const fontFaces = [];

  for (const fontName of fontNames) {
    const font = FONTS[fontName];
    if (!font || !font.googleFont) {
      continue;
    }

    // Get the weights this font supports (limit to common ones for performance)
    const weightsToFetch = font.weights.filter((w) => [400, 500, 600, 700].includes(w));

    for (const weight of weightsToFetch) {
      const fontData = await fetchFontAsBase64(fontName, weight);
      if (fontData) {
        fontFaces.push(`
          @font-face {
            font-family: '${fontData.fontName}';
            font-weight: ${fontData.weight};
            font-style: normal;
            src: url('data:font/${fontData.format};base64,${fontData.base64}') format('${fontData.format}');
          }
        `);
      }
    }
  }

  if (fontFaces.length === 0) {
    console.warn("[Fonts] No fonts could be embedded - using system fallbacks");
    return "";
  }

  console.log(`[Fonts] Embedded ${fontFaces.length} font-faces for ${fontNames.join(", ")}`);
  return fontFaces.join("\n");
}

/**
 * Clear the font cache (useful for testing)
 */
export function clearFontCache() {
  fontCache.clear();
  console.log("[Fonts] Cache cleared");
}

/**
 * TYPO-3: System font fallbacks by category
 * Used when Google Fonts fail to load in SVG rendering
 */
export const FONT_FALLBACKS = {
  // Bold/Impact fonts fall back to system bold fonts
  [FONT_CATEGORIES.IMPACT]: "Impact, 'Arial Black', 'Helvetica Bold', sans-serif",
  [FONT_CATEGORIES.CONDENSED]: "'Arial Narrow', 'Helvetica Neue', Arial, sans-serif",

  // Elegant serifs fall back to system serifs
  [FONT_CATEGORIES.ELEGANT_SERIF]: "Georgia, 'Times New Roman', Times, serif",

  // Modern sans fall back to system sans
  [FONT_CATEGORIES.MODERN_SANS]: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",

  // Friendly rounded - use system with similar feel
  [FONT_CATEGORIES.FRIENDLY_ROUNDED]: "'Trebuchet MS', 'Lucida Grande', Verdana, Arial, sans-serif",

  // Display fonts - bold system alternatives
  [FONT_CATEGORIES.DISPLAY]: "'Comic Sans MS', Impact, 'Arial Black', sans-serif",

  // Script fonts - cursive fallbacks
  [FONT_CATEGORIES.SCRIPT]: "'Brush Script MT', 'Lucida Handwriting', cursive, serif",
};

/**
 * TYPO-3: Get the complete font-family string including fallbacks
 * Returns a CSS-ready font-family string with proper fallback chain
 *
 * @param {string} fontName - Primary font name
 * @returns {string} CSS font-family string with fallbacks
 */
export function getFontWithFallbacks(fontName) {
  const font = FONTS[fontName];

  if (!font) {
    // Unknown font - use general sans-serif fallback
    return `'${fontName}', -apple-system, BlinkMacSystemFont, sans-serif`;
  }

  const fallback = FONT_FALLBACKS[font.category] || "sans-serif";

  return `'${fontName}', ${fallback}`;
}

/**
 * Get all font names for a specific use case
 */
export function getFontsForUseCase(useCase) {
  const useCases = {
    headline_bold: [
      "Bebas Neue",
      "Anton",
      "League Spartan",
      "Black Ops One",
      "Alfa Slab One",
    ],
    headline_elegant: [
      "Playfair Display",
      "Cormorant",
      "Bodoni Moda",
      "DM Serif Display",
    ],
    headline_modern: [
      "Montserrat",
      "Poppins",
      "Inter",
      "Plus Jakarta Sans",
      "Space Grotesk",
    ],
    headline_playful: [
      "Bungee",
      "Righteous",
      "Fredoka One",
      "Bangers",
    ],
    subhead: [
      "Lato",
      "Open Sans",
      "Work Sans",
      "DM Sans",
      "Manrope",
    ],
    accent_script: [
      "Pacifico",
      "Lobster",
      "Dancing Script",
      "Great Vibes",
      "Satisfy",
    ],
    accent_condensed: [
      "Oswald",
      "Barlow Condensed",
      "Roboto Condensed",
      "Fjalla One",
    ],
  };

  return useCases[useCase] || [];
}
