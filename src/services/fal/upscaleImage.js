import { getFalClient } from "./client";

/**
 * Upscale an image using Real-ESRGAN via fal.ai.
 * @param {string} imageUrl - URL of the source image
 * @param {number} [scale=2] - Upscale factor (2 or 4)
 * @returns {Promise<string|null>} Upscaled image URL, or null on failure
 */
export async function upscaleImage(imageUrl, scale = 2) {
  try {
    const fal = getFalClient();

    const result = await fal.subscribe("fal-ai/real-esrgan", {
      input: { image_url: imageUrl, scale },
    });

    const outputUrl = result?.data?.image?.url;
    if (!outputUrl) {
      console.warn("[upscaleImage] No image URL in response");
      return null;
    }

    return outputUrl;
  } catch (error) {
    console.warn("[upscaleImage] Failed:", error.message);
    return null;
  }
}
