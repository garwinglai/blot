/**
 * Instruction-based image edit via nano-banana (Gemini Flash Image) /edit.
 *
 * The workhorse for both Edit ("remove the price tag", "make the wall blue")
 * and — in Phase 2 — Generate (product-in-scene). It is image-to-image: the
 * caller passes the REAL source/product pixels as reference and the model
 * preserves the subject while following the instruction. Short in-image text
 * ("50% OFF") is rendered by the model in the same call.
 *
 * The instruction is built upstream by buildEditInstruction / buildAdInstruction
 * (faithful, minimal, quotes text). This function does not interpret intent.
 *
 * The user picks which image model (Nano Banana / Seedream 4 / Flux Kontext) in
 * the composer; all share the { prompt, image_urls } shape, resolved via the
 * IMAGE_GEN_MODELS catalog. Default Nano Banana.
 *
 * @param {Object} args
 * @param {string[]} args.imageUrls — one or more reference image URLs (the dropped image(s))
 * @param {string} args.instruction — the edit instruction
 * @param {string} [args.model] — image-gen model id: "nanobanana" (default) | "seedream4" | "fluxkontext".
 * @param {number} [args.timeoutMs]
 * @param {number} [args.maxRetries] — override the default retry count (e.g. fewer
 *   retries on a longer timeout so total wall-clock fits a request budget).
 * @returns {Promise<{ok: true, url: string} | {ok: false, error: string, suggestion: string}>}
 */

import { runFalOp, extractImageUrl, extractImageMeta } from "./run";
import { resolveImageModel, withResolution } from "./models";
import { prepareImageUrlsForModel } from "./rasterizeForModel";

export async function editImage({ imageUrls, instruction, model, timeoutMs, maxRetries, meter, aspectRatio, needsText = false, resolution = null }) {
  const rawUrls = (Array.isArray(imageUrls) ? imageUrls : [imageUrls]).filter(Boolean);
  if (rawUrls.length === 0) {
    return { ok: false, error: "No source image to edit.", suggestion: "Drop an image into the chat first." };
  }
  if (!instruction || !instruction.trim()) {
    return { ok: false, error: "No edit instruction.", suggestion: "Tell me what to change about the image." };
  }

  // A vector image (an SVG logo, almost always) has no pixels to decode, and fal
  // fails the ENTIRE call over one such entry with a 422 that names the prompt
  // and never mentions the file. Render it to a PNG here so the other images —
  // which were always fine — still get their generation. See rasterizeForModel.
  const { urls, dropped } = await prepareImageUrlsForModel(rawUrls);
  if (dropped.length > 0) {
    console.warn(`[fal/editImage] dropped ${dropped.length} unreadable image(s): ${dropped.map((u) => u.split("?")[0]).join(", ")}`);
  }
  if (urls.length === 0) {
    return {
      ok: false,
      error: "Couldn't read that image.",
      suggestion: "Try a JPG or PNG version of it.",
    };
  }

  // Deterministic model pick from this call's hard requirements: Auto → the best
  // model that can serve them; a manual pick that can't falls back (with a note).
  // `needsText` is threaded from the caller — the creative brief is where "this
  // concept renders text inside the image" is actually known, and until a brief
  // sets it this defaults false (so Auto behaves exactly as it does today).
  const { entry, note } = resolveImageModel({ refCount: urls.length, needsText, model });
  if (note) console.info(`[fal/editImage] model guard: ${note}`);
  // aspect_ratio is honored by nano-banana-pro/edit (the default tier) — values
  // like "1:1", "4:5", "9:16". Pass it through when the caller wants a specific
  // ratio (the multi-ratio creative variants); omit it otherwise so the model
  // follows the source image as before. Models that don't take the param ignore it.
  const input = {
    prompt: instruction,
    image_urls: urls,
    ...(entry.defaultParams || {}),
    ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
    ...withResolution(entry.slug, resolution),
  };
  const result = await runFalOp({
    op: "edit",
    slug: entry.slug,
    input,
    timeoutMs,
    ...(maxRetries != null ? { maxRetries } : {}),
    meter,
  });
  if (!result.ok) return result;

  const url = extractImageUrl(result.data);
  if (!url) {
    return { ok: false, error: "The image service returned no image.", suggestion: "Try again in a moment." };
  }
  const { width, height } = extractImageMeta(result.data);
  return { ok: true, url, width, height, model: entry.label, ...(note ? { note } : {}) };
}
