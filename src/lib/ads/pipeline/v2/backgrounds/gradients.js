/**
 * GRADIENT background — 2-color linear gradient via SVG overlay.
 *
 * Sharp doesn't have a native gradient API, so we render an SVG with a
 * <linearGradient> and convert it to PNG.
 */

import sharp from "sharp";

/**
 * Convert a CSS angle (0 = top→bottom, 90 = left→right) to SVG gradient coords.
 *
 * @param {number} angleDeg
 * @returns {{ x1: string, y1: string, x2: string, y2: string }}
 */
function angleToSvgCoords(angleDeg) {
  // Normalize to 0-360
  const a = ((angleDeg % 360) + 360) % 360;
  const rad = (a * Math.PI) / 180;

  // SVG gradient runs from (x1,y1) → (x2,y2) in the bounding box.
  // We rotate around the center.
  const x1 = Math.round(50 - 50 * Math.sin(rad));
  const y1 = Math.round(50 + 50 * Math.cos(rad));
  const x2 = Math.round(50 + 50 * Math.sin(rad));
  const y2 = Math.round(50 - 50 * Math.cos(rad));

  return {
    x1: `${x1}%`,
    y1: `${y1}%`,
    x2: `${x2}%`,
    y2: `${y2}%`,
  };
}

/**
 * Create a 2-color linear gradient background.
 *
 * @param {{ color1: string, color2: string, angle: number, width: number, height: number }} opts
 *   angle — CSS convention: 0 = top→bottom, 90 = left→right, 180 = bottom→top
 * @returns {Promise<Buffer>} PNG buffer
 */
export async function createGradient({ color1, color2, angle = 180, width, height }) {
  const coords = angleToSvgCoords(angle);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <linearGradient id="g" x1="${coords.x1}" y1="${coords.y1}" x2="${coords.x2}" y2="${coords.y2}">
        <stop offset="0%" stop-color="${color1}" />
        <stop offset="100%" stop-color="${color2}" />
      </linearGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#g)" />
  </svg>`;

  return sharp(Buffer.from(svg))
    .png()
    .toBuffer();
}
