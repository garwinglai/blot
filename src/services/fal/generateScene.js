import { getFalClient } from "./client";

/**
 * Generate a scene with a product image using Flux Dev via fal.ai.
 * Optional — not called in the main creative pipeline.
 * @param {Object} params
 * @param {string} params.productImageUrl - Product image URL
 * @param {string} params.scenePrompt - Text prompt describing the scene
 * @param {number} [params.width=1080] - Output width
 * @param {number} [params.height=1080] - Output height
 * @returns {Promise<string|null>} Generated image URL, or null on failure
 */
export async function generateScene({
  productImageUrl,
  scenePrompt,
  width = 1080,
  height = 1080,
}) {
  try {
    const fal = getFalClient();

    const result = await fal.subscribe("fal-ai/flux/dev", {
      input: {
        prompt: scenePrompt,
        image_url: productImageUrl,
        image_size: { width, height },
      },
    });

    const outputUrl = result?.data?.images?.[0]?.url;
    if (!outputUrl) {
      console.warn("[generateScene] No image URL in response");
      return null;
    }

    return outputUrl;
  } catch (error) {
    console.warn("[generateScene] Failed:", error.message);
    return null;
  }
}
