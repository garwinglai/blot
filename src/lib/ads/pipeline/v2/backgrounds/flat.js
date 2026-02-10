/**
 * FLAT_COLOR background — single solid color.
 */

import sharp from "sharp";

/**
 * Parse hex color to { r, g, b }.
 * @param {string} hex - e.g. "#1a1a2e" or "1a1a2e"
 */
function hexToRgb(hex) {
  const h = hex.replace("#", "");
  return {
    r: parseInt(h.substring(0, 2), 16) || 0,
    g: parseInt(h.substring(2, 4), 16) || 0,
    b: parseInt(h.substring(4, 6), 16) || 0,
  };
}

/**
 * Create a solid-color background buffer.
 *
 * @param {{ color: string, width: number, height: number }} opts
 * @returns {Promise<Buffer>} PNG buffer
 */
export async function createFlatColor({ color, width, height }) {
  const rgb = hexToRgb(color || "#f5f5f5");

  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: rgb,
    },
  })
    .png()
    .toBuffer();
}
