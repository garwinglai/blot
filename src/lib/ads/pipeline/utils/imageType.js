/**
 * Image Type Detection
 *
 * Detects whether a product image has a transparent background (suitable for
 * compositing onto an AI-generated background) or is a full scene / lifestyle
 * photo (should be used as the ad background itself).
 */

import sharp from "sharp";

/**
 * Detect whether a product image is a full scene or has a transparent background.
 *
 * @param {Buffer} buffer - Image buffer
 * @returns {Promise<"transparent" | "full_scene">}
 *   - "transparent": Image has an alpha channel with >10% transparent pixels.
 *     Best composited onto a generated background.
 *   - "full_scene": Image is opaque (no alpha or negligible transparency).
 *     Best used as the ad canvas itself with text overlay.
 */
export async function detectImageType(buffer) {
  try {
    const metadata = await sharp(buffer).metadata();

    // No alpha channel → definitely a full scene photo
    if (!metadata.hasAlpha) {
      console.log("[ImageType] No alpha channel → full_scene");
      return "full_scene";
    }

    // Has alpha — check how much is actually transparent.
    // Sample the alpha channel and count transparent pixels.
    const { data } = await sharp(buffer)
      .ensureAlpha()
      .extractChannel(3) // alpha channel
      .raw()
      .toBuffer({ resolveWithObject: true });

    let transparentPixels = 0;
    for (let i = 0; i < data.length; i++) {
      if (data[i] < 128) transparentPixels++;
    }

    const transparentRatio = transparentPixels / data.length;
    const type = transparentRatio > 0.1 ? "transparent" : "full_scene";

    console.log(
      `[ImageType] Alpha detected: ${(transparentRatio * 100).toFixed(1)}% transparent → ${type}`
    );

    return type;
  } catch (error) {
    console.warn("[ImageType] Detection failed, defaulting to full_scene:", error.message);
    return "full_scene";
  }
}
