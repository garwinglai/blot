/**
 * Color extraction utilities for brand analysis
 */

/**
 * Check if a hex color is a neutral (black, white, or gray)
 */
export function isNeutralColor(hex) {
  const normalized = hex.toLowerCase().replace("#", "");
  const neutrals = ["000", "fff", "000000", "ffffff", "111", "222", "333", "eee", "ddd", "ccc", "bbb", "aaa", "999", "888", "777", "666", "555", "444"];
  if (neutrals.includes(normalized)) return true;

  // Check if it's a gray (R ≈ G ≈ B)
  if (normalized.length === 6) {
    const r = parseInt(normalized.slice(0, 2), 16);
    const g = parseInt(normalized.slice(2, 4), 16);
    const b = parseInt(normalized.slice(4, 6), 16);
    const maxDiff = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
    return maxDiff < 20;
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
Neutral colors: ${neutralColors.slice(0, 5).join(", ") || "none"}
Style attributes: ${styleMatches.slice(0, 5).join(" | ") || "none"}`;
}
