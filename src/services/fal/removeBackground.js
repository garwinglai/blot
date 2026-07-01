import { runFalOp, extractImageUrl } from "./run";

/**
 * Remove background from an image using BiRefNet via fal.ai.
 *
 * CONTRACT: returns a URL string on success, or null on ANY failure.
 * This null-on-failure contract is load-bearing — prepareImages.js does
 * `if (processedUrl)` and falls back to the original URL when it's falsy.
 * Do NOT change this to return an error object; the new chat-tool path maps
 * null → { error } at the tool layer instead (see services/fal image tools).
 *
 * @param {string} imageUrl - URL of the source image
 * @returns {Promise<string|null>} Transparent image URL, or null on failure
 */
export async function removeBackground(imageUrl, { meter } = {}) {
  const result = await runFalOp({ op: "remove_bg", input: { image_url: imageUrl }, meter });
  if (!result.ok) {
    console.warn("[removeBackground] failed:", result.error);
    return null;
  }
  const url = extractImageUrl(result.data);
  if (!url) {
    console.warn("[removeBackground] no image URL in response");
    return null;
  }
  return url;
}
