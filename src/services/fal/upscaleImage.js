/**
 * Upscale an image via clarity-upscaler (final-polish resolution boost).
 *
 * @param {Object} args
 * @param {string} args.imageUrl
 * @param {number} [args.timeoutMs]
 * @returns {Promise<{ok: true, url: string} | {ok: false, error: string, suggestion: string}>}
 */

import { runFalOp, extractImageUrl } from "./run";

export async function upscaleImage({ imageUrl, timeoutMs, meter }) {
  if (!imageUrl) {
    return { ok: false, error: "No image to upscale.", suggestion: "Attach or generate an image first." };
  }
  const result = await runFalOp({ op: "upscale", input: { image_url: imageUrl }, timeoutMs, meter });
  if (!result.ok) return result;

  const url = extractImageUrl(result.data);
  if (!url) {
    return { ok: false, error: "The upscaler returned no image.", suggestion: "Try again in a moment." };
  }
  return { ok: true, url };
}
