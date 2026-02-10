/**
 * Background Assembly Helper
 *
 * For LIFESTYLE_CROP mode, the product image itself becomes the background.
 * This module handles cropping / fitting to the canvas.
 *
 * For all other background classes, resolveBackground() in backgrounds/index.js
 * is used directly.
 */

import sharp from "sharp";

/**
 * Prepare a lifestyle photo as the full-canvas background.
 *
 * Resizes to cover the canvas (crop if needed). No overlays applied.
 *
 * @param {Buffer} imageBuffer — the lifestyle product photo
 * @param {{ width: number, height: number }} canvas
 * @param {Object} [opts] — reserved for future use
 * @returns {Promise<Buffer>} PNG buffer
 */
export async function prepareLifestyleBackground(imageBuffer, canvas, opts = {}) {
  const { width, height } = canvas;

  const base = await sharp(imageBuffer)
    .resize(width, height, { fit: "cover", position: "center" })
    .png()
    .toBuffer();

  return base;
}
