/**
 * Text-to-image generation — a picture from a prompt, with NO reference image.
 *
 * The sibling of editImage, and the first path in the codebase that can produce
 * an image for a business holding no photograph of anything. Until this existed
 * every route ended at editImage's "No source image to edit", so a SaaS, an
 * agency, or anyone who simply had not photographed their product yet could not
 * generate a single creative.
 *
 * WHAT THIS IS AND IS NOT FOR. Text-to-image invents. That is the point for a
 * concept or a metaphor, and it is a hazard for a real physical product: asked
 * twice, it returns two different bottles. So the product path uses this ONCE to
 * manufacture a seed the user approves, and every ad after that is image-to-image
 * against that seed. Calling this per-ad for a real product is how a campaign
 * ends up advertising four different products.
 *
 * `draft` selects the economy tier. Use it for candidates in a picker, where the
 * user keeps one and discards the rest.
 *
 * @param {Object} args
 * @param {string} args.instruction — the full prompt
 * @param {string} [args.model] — image model id, or "auto"
 * @param {string} [args.aspectRatio] — "1:1" | "4:5" | "9:16" etc.
 * @param {boolean} [args.draft] — economy tier for throwaway candidates
 * @param {Object} [args.meter] — REQUIRED in any user-facing path; without it the
 *   generation runs unmetered and we absorb the Fal cost (runFalOp warns loudly).
 * @param {number} [args.timeoutMs]
 * @param {number} [args.maxRetries]
 * @returns {Promise<{ok: true, url, width, height, model} | {ok: false, error, suggestion}>}
 */

import { runFalOp, extractImageUrl, extractImageMeta } from "./run";
import { resolveImageModel, t2iSlugFor, withResolution } from "./models";

export async function generateImage({
  instruction, model, aspectRatio, draft = false, meter, timeoutMs, maxRetries, needsText = false, resolution = null,
}) {
  if (!instruction || !instruction.trim()) {
    return {
      ok: false,
      error: "No description to generate from.",
      suggestion: "Describe what the image should show.",
    };
  }

  // refCount 0 is what marks this a text-to-image call, so the resolver skips
  // every entry that can only edit.
  const { entry, note } = resolveImageModel({ refCount: 0, needsText, model });
  if (note) console.info(`[fal/generateImage] model guard: ${note}`);

  const slug = t2iSlugFor(entry, { draft });
  const result = await runFalOp({
    op: "generate",
    slug,
    input: {
      prompt: instruction,
      ...(entry.defaultParams || {}),
      ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
      ...withResolution(slug, resolution),
    },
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
  return { ok: true, url, width, height, model: entry.label, slug, ...(note ? { note } : {}) };
}
