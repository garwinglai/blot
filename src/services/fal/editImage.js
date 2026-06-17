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

import { runFalOp, extractImageUrl } from "./run";
import { resolveImageModel } from "./models";

export async function editImage({ imageUrls, instruction, model, timeoutMs, maxRetries, meter }) {
  const urls = (Array.isArray(imageUrls) ? imageUrls : [imageUrls]).filter(Boolean);
  if (urls.length === 0) {
    return { ok: false, error: "No source image to edit.", suggestion: "Drop an image into the chat first." };
  }
  if (!instruction || !instruction.trim()) {
    return { ok: false, error: "No edit instruction.", suggestion: "Tell me what to change about the image." };
  }

  // Deterministic model pick from the ref-image count: Auto → best general;
  // a manual pick that can't handle this many references falls back (with a note).
  const { entry, note } = resolveImageModel({ refCount: urls.length, model });
  if (note) console.info(`[fal/editImage] model guard: ${note}`);
  const result = await runFalOp({
    op: "edit",
    slug: entry.slug,
    input: { prompt: instruction, image_urls: urls, ...(entry.defaultParams || {}) },
    timeoutMs,
    ...(maxRetries != null ? { maxRetries } : {}),
    meter,
  });
  if (!result.ok) return result;

  const url = extractImageUrl(result.data);
  if (!url) {
    return { ok: false, error: "The image service returned no image.", suggestion: "Try again in a moment." };
  }
  return { ok: true, url, model: entry.label, ...(note ? { note } : {}) };
}
