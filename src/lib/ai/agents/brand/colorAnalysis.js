/**
 * Color extraction utilities for brand analysis
 */

/**
 * Check if a hex color is a neutral (black, white, or gray)
 * Tightened threshold to avoid treating subtle grays as brand colors
 */
export function isNeutralColor(hex) {
  const normalized = hex.toLowerCase().replace("#", "");
  const neutrals = ["000", "fff", "000000", "ffffff", "111", "222", "333", "eee", "ddd", "ccc", "bbb", "aaa", "999", "888", "777", "666", "555", "444"];
  if (neutrals.includes(normalized)) return true;

  // Handle 3-digit hex codes by expanding them
  let fullHex = normalized;
  if (normalized.length === 3) {
    fullHex = normalized[0] + normalized[0] + normalized[1] + normalized[1] + normalized[2] + normalized[2];
  }

  // Check if it's a gray (R ≈ G ≈ B)
  if (fullHex.length === 6) {
    const r = parseInt(fullHex.slice(0, 2), 16);
    const g = parseInt(fullHex.slice(2, 4), 16);
    const b = parseInt(fullHex.slice(4, 6), 16);

    // Tightened threshold from 20 to 10 to avoid #808080 and similar grays passing
    const maxDiff = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
    if (maxDiff < 10) return true;

    // Also check HSL saturation - very low saturation colors are neutral
    // even if they have slight color tints
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const lightness = (max + min) / 2;
    const saturation = max === min ? 0 : (max - min) / (lightness > 127 ? (510 - max - min) : (max + min));

    // Saturation below 5% and not very dark/light = neutral
    if (saturation < 0.05 && lightness > 20 && lightness < 235) return true;
  }

  return false;
}

/**
 * Extract color-related CSS from HTML content
 * Looks for inline styles, CSS properties with color values
 */
export function extractColorHints(html) {
  if (!html) return "";

  const colorPatterns = [];

  // Extract hex colors
  const hexMatches = html.match(/#[0-9A-Fa-f]{3,6}\b/g) || [];
  colorPatterns.push(...new Set(hexMatches));

  // Extract rgb/rgba colors
  const rgbMatches = html.match(/rgba?\([^)]+\)/g) || [];
  colorPatterns.push(...new Set(rgbMatches));

  // Extract style attributes with color info
  const styleMatches = html.match(/style="[^"]*(?:color|background)[^"]*"/gi) || [];

  if (colorPatterns.length === 0 && styleMatches.length === 0) {
    return "";
  }

  // Separate brand colors from neutrals
  const brandColors = colorPatterns.filter((c) => !isNeutralColor(c));
  const neutralColors = colorPatterns.filter((c) => isNeutralColor(c));

  return `\n\n--- Color hints extracted from HTML ---
BRAND COLORS (use these for PRIMARY/SECONDARY): ${brandColors.slice(0, 15).join(", ") || "none found - look for colors in content"}
Neutral colors (the GROUND is normally one of these — the page background): ${neutralColors.slice(0, 5).join(", ") || "none"}
Style attributes: ${styleMatches.slice(0, 5).join(" | ") || "none"}`;
}
