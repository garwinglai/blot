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

// ── Video models ───────────────────────────────────────────────────────────
// Image-to-video for reel generation. Kling v2.1 (standard) gives strong product
// motion at a sane price; swap the slug via REEL_VIDEO_MODEL (e.g. "fal-ai/wan-i2v"
// for cheaper, or a newer Kling) — one line, here only. Reels are vertical (9:16);
// Kling takes duration as a string enum ("5" | "10").
const REEL_VIDEO_SLUG =
  process.env.REEL_VIDEO_MODEL || "fal-ai/kling-video/v2.1/standard/image-to-video";

export const VIDEO_MODELS = {
  reel: {
    slug: REEL_VIDEO_SLUG,
    defaultParams: {
      duration: "5",
      aspect_ratio: "9:16",
      negative_prompt: "blur, distort, low quality, warped product, text artifacts, extra limbs",
      cfg_scale: 0.5,
    },
  },
};

const ALL_MODELS = { ...IMAGE_MODELS, ...VIDEO_MODELS };

/**
 * Resolve an op to its { slug, defaultParams }. Throws on an unknown op so a
 * typo fails loudly at the call site rather than silently hitting the wrong
 * model.
 * @param {"edit"|"remove_bg"|"upscale"|"reel"} op
 */
export function modelForOp(op) {
  const entry = ALL_MODELS[op];
  if (!entry) {
    throw new Error(`[fal/models] Unknown op: ${op}`);
  }
  return entry;
}
