/**
 * Product Image Classification
 *
 * Determines whether a product image is:
 *   - transparent (PNG cutout) → needs a composed background
 *   - full_scene (lifestyle / studio photo) → IS the background
 *
 * Refactored from pipeline/utils/imageType.js with added metadata.
 */

import sharp from "sharp";

/**
 * @typedef {Object} ImageClassification
 * @property {"transparent"|"full_scene"} type
 * @property {boolean} isTransparent
 * @property {boolean} isLifestyle
 * @property {number} width
 * @property {number} height
 */

/**
 * Classify a product image buffer.
 *
 * @param {Buffer} buffer — raw image bytes
 * @returns {Promise<ImageClassification>}
 */
export async function classifyProductImage(buffer) {
  try {
    const metadata = await sharp(buffer).metadata();
    const { width = 0, height = 0, hasAlpha = false } = metadata;

    // No alpha channel → definitely a full scene photo
    if (!hasAlpha) {
      return { type: "full_scene", isTransparent: false, isLifestyle: true, width, height };
    }

    // Has alpha — sample the channel to decide if it's truly transparent
    const { data } = await sharp(buffer)
      .ensureAlpha()
      .extractChannel(3)      // alpha channel
      .raw()
      .toBuffer({ resolveWithObject: true });

    let transparentPixels = 0;
    for (let i = 0; i < data.length; i++) {
      if (data[i] < 128) transparentPixels++;
    }

    const transparentRatio = transparentPixels / data.length;

    // More than 10% transparent pixels → cutout / transparent product image
    const isTransparent = transparentRatio > 0.1;
    const type = isTransparent ? "transparent" : "full_scene";

    console.log(
      `[Classify] Alpha: ${(transparentRatio * 100).toFixed(1)}% transparent → ${type}`
    );

    return {
      type,
      isTransparent,
      isLifestyle: !isTransparent,
      width,
      height,
    };
  } catch (error) {
    console.warn("[Classify] Detection failed, defaulting to full_scene:", error.message);
    return { type: "full_scene", isTransparent: false, isLifestyle: true, width: 0, height: 0 };
  }
}
