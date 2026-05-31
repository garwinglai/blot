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
 * @param {Object} args
 * @param {string[]} args.imageUrls — one or more reference image URLs (the dropped image(s))
 * @param {string} args.instruction — the edit instruction
 * @param {number} [args.timeoutMs]
 * @returns {Promise<{ok: true, url: string} | {ok: false, error: string, suggestion: string}>}
 */

import { runFalOp, extractImageUrl } from "./run";

export async function editImage({ imageUrls, instruction, timeoutMs }) {
  const urls = (Array.isArray(imageUrls) ? imageUrls : [imageUrls]).filter(Boolean);
  if (urls.length === 0) {
    return { ok: false, error: "No source image to edit.", suggestion: "Drop an image into the chat first." };
  }
  if (!instruction || !instruction.trim()) {
    return { ok: false, error: "No edit instruction.", suggestion: "Tell me what to change about the image." };
  }

  const result = await runFalOp({
    op: "edit",
    input: { prompt: instruction, image_urls: urls },
    timeoutMs,
  });
  if (!result.ok) return result;

  const url = extractImageUrl(result.data);
  if (!url) {
    return { ok: false, error: "The image service returned no image.", suggestion: "Try again in a moment." };
  }
  return { ok: true, url };
}
