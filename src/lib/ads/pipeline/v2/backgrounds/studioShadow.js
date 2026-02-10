/**
 * STUDIO_SHADOW background — solid base + radial spotlight vignette.
 *
 * Creates a studio-sweep look: lighter center, darker edges.
 * Fully synthetic via Sharp + SVG — no AI generation.
 */

import sharp from "sharp";

/**
 * Create a studio-style background with radial spotlight.
 *
 * @param {{ baseColor: string, spotlightColor: string, width: number, height: number }} opts
 * @returns {Promise<Buffer>} PNG buffer
 */
export async function createStudioShadow({ baseColor, spotlightColor, width, height }) {
  // Radial gradient SVG — lighter center, darker edges
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs>
      <radialGradient id="spot" cx="50%" cy="45%" r="55%" fx="50%" fy="45%">
        <stop offset="0%"  stop-color="${spotlightColor}" stop-opacity="0.45" />
        <stop offset="70%" stop-color="${spotlightColor}" stop-opacity="0.08" />
        <stop offset="100%" stop-color="${baseColor}" stop-opacity="0" />
      </radialGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="${baseColor}" />
    <rect width="${width}" height="${height}" fill="url(#spot)" />
  </svg>`;

  return sharp(Buffer.from(svg))
    .png()
    .toBuffer();
}
