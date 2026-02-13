/**
 * Upscale small images to meet fal.ai minimum dimensions (256x256).
 * Uses fal-ai/esrgan for quality upscaling.
 */

import { getFalClient } from "@/services/fal/client";
import { uploadImageToFal } from "@/services/fal/generate";

const MIN_DIMENSION = 256;

/**
 * Get image dimensions from URL (fetch + parse PNG/JPEG header).
 * Lightweight - no sharp dependency.
 * @param {string} url
 * @returns {Promise<{ width: number, height: number } | null>}
 */
async function getImageDimensions(url) {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    if (bytes.length < 24) return null;

    // PNG: bytes 16-23 are width (4) and height (4) big-endian
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e) {
      const width = (bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19];
      const height = (bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23];
      return { width, height };
    }

    // JPEG: find SOF0 (0xFF 0xC0) or SOF2 (0xFF 0xC2)
    let i = 2;
    while (i < bytes.length - 7) {
      if (bytes[i] === 0xff && (bytes[i + 1] === 0xc0 || bytes[i + 1] === 0xc2)) {
        const height = (bytes[i + 5] << 8) | bytes[i + 6];
        const width = (bytes[i + 7] << 8) | bytes[i + 8];
        return { width, height };
      }
      i++;
    }
    return null;
  } catch (_) {
    return null;
  }
}

/**
 * Upscale image via fal-ai/esrgan if it's below min dimensions.
 * @param {string} imageUrl - URL of image (will be uploaded to fal if needed)
 * @param {Function} [streamCallback] - Optional callback for progress
 * @returns {Promise<string>} - Upscaled image URL (fal.media) or original if no upscale needed
 */
export async function upscaleSmallImage(imageUrl, streamCallback = () => {}) {
  if (!imageUrl) return imageUrl;
  if (imageUrl.includes("fal.media") || imageUrl.includes("fal.run")) {
    // Already on fal - we'd need to fetch to check dimensions
  }

  const dims = await getImageDimensions(imageUrl);
  if (!dims) {
    // Can't parse dimensions - assume OK, let downstream fail if not
    return imageUrl;
  }

  const minSide = Math.min(dims.width, dims.height);
  if (minSide >= MIN_DIMENSION) return imageUrl;

  streamCallback({ type: "thinking", step: "Upscaling small image for compatibility..." });

  const fal = getFalClient();
  const falUrl = imageUrl.includes("fal.media") || imageUrl.includes("fal.run")
    ? imageUrl
    : await uploadImageToFal(imageUrl);

  // Scale factor: need min 256, so ceil(256 / minSide) with minimum 2
  const scale = Math.max(2, Math.ceil(MIN_DIMENSION / minSide));

  const result = await fal.subscribe("fal-ai/esrgan", {
    input: {
      image_url: falUrl,
      scale,
      model: "RealESRGAN_x4plus",
      output_format: "png",
    },
    logs: true,
  });

  const upscaledUrl = result.data?.image?.url || result.image?.url;
  if (!upscaledUrl) throw new Error("Upscale failed: no output URL");
  return upscaledUrl;
}
