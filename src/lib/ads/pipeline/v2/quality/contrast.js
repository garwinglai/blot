/**
 * WCAG Contrast Utilities
 *
 * Computes contrast ratios between colors for accessibility compliance.
 */

/**
 * Parse a color string to { r, g, b } (0-255).
 * Supports: #hex, rgb(), rgba()
 *
 * @param {string} color
 * @returns {{ r: number, g: number, b: number }}
 */
export function parseColor(color) {
  if (!color) return { r: 0, g: 0, b: 0 };

  // Hex
  if (color.startsWith("#")) {
    const h = color.replace("#", "");
    const full = h.length === 3
      ? h.split("").map((c) => c + c).join("")
      : h;
    return {
      r: parseInt(full.substring(0, 2), 16) || 0,
      g: parseInt(full.substring(2, 4), 16) || 0,
      b: parseInt(full.substring(4, 6), 16) || 0,
    };
  }

  // rgb() / rgba()
  const match = color.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (match) {
    return { r: +match[1], g: +match[2], b: +match[3] };
  }

  // Named fallback
  return { r: 0, g: 0, b: 0 };
}

/**
 * Relative luminance per WCAG 2.1.
 * @param {{ r: number, g: number, b: number }} color — 0-255
 * @returns {number} 0.0 – 1.0
 */
export function relativeLuminance({ r, g, b }) {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

/**
 * WCAG contrast ratio between two colors.
 *
 * @param {string} colorA — hex or rgb string
 * @param {string} colorB — hex or rgb string
 * @returns {{ ratio: number, passes_aa_large: boolean, passes_aa: boolean }}
 */
export function contrastRatio(colorA, colorB) {
  const lumA = relativeLuminance(parseColor(colorA));
  const lumB = relativeLuminance(parseColor(colorB));
  const lighter = Math.max(lumA, lumB);
  const darker  = Math.min(lumA, lumB);
  const ratio   = (lighter + 0.05) / (darker + 0.05);

  return {
    ratio: Math.round(ratio * 100) / 100,
    passes_aa_large: ratio >= 3.0,
    passes_aa: ratio >= 4.5,
  };
}

/**
 * Given a background color, pick the best text color (white or black)
 * that meets WCAG AA for large text.
 *
 * @param {string} bgColor — hex
 * @returns {string} "#FFFFFF" or "#000000"
 */
export function bestTextColor(bgColor) {
  const lum = relativeLuminance(parseColor(bgColor));
  // Light background → dark text, dark background → light text
  return lum > 0.4 ? "#000000" : "#FFFFFF";
}
