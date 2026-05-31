/**
 * Deterministic image-model registry — the single source of Fal model slugs.
 *
 * The LLM reasons about INTENT and writes the instruction; it NEVER picks the
 * model. Each operation maps to exactly one model here. Swapping a model (or
 * the nano-banana tier) is a one-line change in this file and nowhere else.
 *
 *   op          model                          why
 *   ----------  -----------------------------  --------------------------------
 *   edit        nano-banana (Gemini Flash Img)  image-to-image: preserves the
 *                                               subject, rebuilds the scene,
 *                                               renders short in-image text.
 *   remove_bg   birefnet                        deterministic, cheap cutout.
 *   upscale     clarity-upscaler                final-polish resolution boost.
 *
 * nano-banana tier: "pro" (quality) is the default. Flip IMAGE_NANOBANANA_TIER
 * to "2" (fast/cheap) after a quality spike if Pro is overkill. Both expose the
 * same /edit endpoint shape (input image(s) + prompt).
 */

const NANOBANANA_TIER = process.env.IMAGE_NANOBANANA_TIER === "2" ? "2" : "pro";

const NANOBANANA_EDIT_SLUG = `fal-ai/nano-banana-${NANOBANANA_TIER}/edit`;

export const IMAGE_MODELS = {
  edit: {
    slug: NANOBANANA_EDIT_SLUG,
    // nano-banana /edit takes one or more reference images + a text prompt and
    // returns edited image(s). num_images stays 1 — chat is the iteration loop
    // (see BLOT-IMAGE-STUDIO-BUILD.md "Results per request").
    defaultParams: { num_images: 1 },
  },
  remove_bg: {
    slug: "fal-ai/birefnet",
    defaultParams: {},
  },
  upscale: {
    slug: "fal-ai/clarity-upscaler",
    defaultParams: {},
  },
};

/**
 * Resolve an op to its { slug, defaultParams }. Throws on an unknown op so a
 * typo fails loudly at the call site rather than silently hitting the wrong
 * model.
 * @param {"edit"|"remove_bg"|"upscale"} op
 */
export function modelForOp(op) {
  const entry = IMAGE_MODELS[op];
  if (!entry) {
    throw new Error(`[fal/models] Unknown image op: ${op}`);
  }
  return entry;
}
