/**
 * Colour maths with no dependencies. Everything here is arithmetic on a hex
 * string, and every one of these functions is a handful of lines.
 *
 * ⚠️ IT IS A SEPARATE FILE FROM colorName.js BECAUSE OF WHAT THAT ONE IMPORTS.
 * `color-name-list` is 30,044 named colours — 287 KB gzipped, and colorName.js
 * used to build a 30k-key object and a nearest-colour index at MODULE LOAD, so
 * merely importing `hexToRgb` from it downloaded the dictionary and then spent
 * ~60ms of main thread (measured in node on an M-series Mac; more in a browser)
 * before the Brand panel could paint a single swatch. Two of the four importers
 * only ever wanted the arithmetic. They import this now, and the dictionary
 * loads only for the one thing that actually needs names.
 */

/**
 * Convert hex to RGB object
 * @param {string} hex - Hex color (with or without #)
 * @returns {{ r: number, g: number, b: number } | null}
 */
export function hexToRgb(hex) {
  if (!hex) return null;
  const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  if (!result) return null;
  return {
    r: parseInt(result[1], 16),
    g: parseInt(result[2], 16),
    b: parseInt(result[3], 16),
  };
}

/**
 * Format RGB as string
 * @param {{ r: number, g: number, b: number }} rgb
 * @returns {string} Like "rgb(123, 104, 238)"
 */
export function formatRgb(rgb) {
  if (!rgb) return "";
  return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
}

/**
 * Check if a color is too light (close to white/background)
 * Used to add outline to light-colored splats for visibility
 * @param {string} hex - Hex color (with or without #)
 * @returns {boolean} True if color is too light
 */
export function isLightColor(hex) {
  if (!hex) return false;
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  // Calculate luminance (perceived brightness)
  const luminance = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
  return luminance > 0.85; // Threshold for "too light"
}

/**
 * Migrate colors to the current role-keyed structure.
 * Handles: null, old role-based array, old flat array, new structure
 *
 * ⚠️ A ROLE THIS DOES NOT KNOW ABOUT STILL HAS TO SURVIVE. The current shape is
 * passed through untouched, which is what lets `neutral` (the ground the brand's
 * own pages sit on, written by the brand import) reach the editor and the art
 * director. The legacy branches below only ever saw two colours and can only
 * return two — they run on shapes that predate the ground and never carried one.
 *
 * @param {Object|Array} colors - Colors in any format
 * @returns {Object} { primary: [{hex}|null], secondary: [{hex}|null], ...roles }
 */
export function migrateColors(colors) {
  // Handle null/undefined - return empty structure
  if (!colors) {
    return { primary: [null], secondary: [null] };
  }

  // New format: { primary: [{hex}], secondary: [{hex}] }
  if (colors.primary && colors.secondary) {
    return colors;
  }

  // Legacy format with accents
  if (colors.primary && colors.accents) {
    return {
      primary: colors.primary?.[0] ? [colors.primary[0]] : [null],
      secondary: colors.primary?.[1] ? [colors.primary[1]] : (colors.accents?.[0] ? [colors.accents[0]] : [null]),
    };
  }

  // Handle old array formats
  let oldArray = [];

  if (Array.isArray(colors)) {
    // Old role-based format: [{ role: "primary", hex }, ...]
    if (colors[0]?.role) {
      const roleOrder = ["primary", "secondary", "accent1", "accent2", "accent3"];
      oldArray = roleOrder
        .map((role) => colors.find((c) => c.role === role))
        .map((c, i) => (c ? { hex: c.hex, blobIndex: i } : null));
    } else {
      // Old flat array: [{ hex, blobIndex }, ...]
      oldArray = colors.map((c, i) => (c ? { hex: c.hex, blobIndex: c.blobIndex ?? i } : null));
    }
  }

  // Pad array to at least 2 elements
  while (oldArray.length < 2) {
    oldArray.push(null);
  }

  return {
    primary: oldArray[0] ? [oldArray[0]] : [null],
    secondary: oldArray[1] ? [oldArray[1]] : [null],
  };
}
