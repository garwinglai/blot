import { getFalClient } from "./client";

/**
 * Remove background from an image using BiRefNet via fal.ai.
 * @param {string} imageUrl - URL of the source image
 * @returns {Promise<string|null>} Transparent image URL, or null on failure
 */
export async function removeBackground(imageUrl) {
  try {
    const fal = getFalClient();

    const result = await fal.subscribe("fal-ai/birefnet", {
      input: { image_url: imageUrl },
    });

    const outputUrl = result?.data?.image?.url;
    if (!outputUrl) {
      console.warn("[removeBackground] No image URL in response");
      return null;
    }

    return outputUrl;
  } catch (error) {
    console.warn("[removeBackground] Failed:", error.message);
    return null;
  }
}
