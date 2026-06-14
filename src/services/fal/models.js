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
  // inpaint = true masked edit (Canvas studio). flux fill regenerates ONLY the
  // white area of the mask and leaves black pixels untouched — the surgical
  // "remove/replace this exact spot" the editor's Brush + Smart Select feed.
  inpaint: {
    slug: "fal-ai/flux-pro/v1/fill",
    defaultParams: { output_format: "png" },
  },
  // segment = Smart Select. SAM2 turns a click point into a mask of that object
  // (white = object on black), used both as the on-canvas apricot selection
  // overlay and directly as the inpaint mask.
  segment: {
    slug: "fal-ai/sam2/image",
    defaultParams: {},
  },
};

// ── Reel video models (image-to-video) ──────────────────────────────────────
// Three USER-selectable models for animating a still ad frame into a vertical
// reel clip. Default Seedance 2.0. Unlike the image registry (one model per op),
// the reel model is chosen by the user in the composer — we're A/B-ing quality
// on real products during the test phase. The LLM still never picks; the human
// does. Each model's input schema differs, so each carries its own buildInput()
// mapping from a common request { imageUrl, prompt, durationSec, endImageUrl }.
// Slugs overridable per-model via env. Schemas verified against Fal OpenAPI.
const DURATION_DEFAULT_SEC = 5;
const REEL_NEGATIVE = "blur, distort, low quality, warped product, text artifacts, extra limbs";

export const REEL_MODELS = {
  // Seedance 2.0 — image_url, integer-second duration (4–15), 9:16, native audio.
  seedance: {
    id: "seedance",
    label: "Seedance 2.0",
    short: "Seedance",
    desc: "ByteDance · short-form native",
    slug: process.env.REEL_MODEL_SEEDANCE || "bytedance/seedance-2.0/image-to-video",
    // Seedance bills PER TOKEN, and token count scales with resolution² ×
    // duration × audio — so 1080p was ~2x the cost of 720p. 720p is the right
    // default for phone-viewed reels; bump to 1080p only for a final render.
    buildInput: ({ imageUrl, prompt, durationSec, endImageUrl }) => ({
      image_url: imageUrl,
      prompt,
      resolution: process.env.REEL_SEEDANCE_RESOLUTION || "720p",
      aspect_ratio: "9:16",
      duration: durationSec || DURATION_DEFAULT_SEC,
      generate_audio: true,
      ...(endImageUrl ? { end_image_url: endImageUrl } : {}),
    }),
  },
  // Kling 3.0 — start_image_url (NOT image_url), string duration ("3"–"15"), no
  // aspect_ratio param (output ratio follows the source image, so feed a vertical
  // frame for a 9:16 reel). Native audio + cfg_scale.
  kling3: {
    id: "kling3",
    label: "Kling 3.0",
    short: "Kling 3",
    desc: "Cinematic motion",
    slug: process.env.REEL_MODEL_KLING || "fal-ai/kling-video/v3/standard/image-to-video",
    buildInput: ({ imageUrl, prompt, durationSec, endImageUrl }) => ({
      start_image_url: imageUrl,
      prompt,
      duration: String(durationSec || DURATION_DEFAULT_SEC),
      generate_audio: true,
      negative_prompt: REEL_NEGATIVE,
      cfg_scale: 0.5,
      ...(endImageUrl ? { end_image_url: endImageUrl } : {}),
    }),
  },
  // Veo 3.1 — image_url, duration enum ("4s"|"6s"|"8s"), 9:16, native audio.
  veo3: {
    id: "veo3",
    label: "Veo 3.1",
    short: "Veo 3.1",
    desc: "Google · top realism",
    slug: process.env.REEL_MODEL_VEO || "fal-ai/veo3.1/image-to-video",
    buildInput: ({ imageUrl, prompt, durationSec }) => ({
      image_url: imageUrl,
      prompt,
      duration: (durationSec || DURATION_DEFAULT_SEC) >= 8 ? "8s" : "6s",
      aspect_ratio: "9:16",
      resolution: "1080p",
      generate_audio: true,
      // Veo runs a separate TEXT content-checker on the prompt that false-flags
      // benign product scenes (e.g. "dog settles onto the pet bed") which Seedance
      // and Kling pass cleanly. auto_fix lets Veo auto-rewrite a flagged prompt
      // instead of hard-erroring; safety_tolerance "6" is the most permissive
      // OUTPUT tier. Both are appropriate for first-party product ad content.
      auto_fix: true,
      safety_tolerance: "6",
      // No negative_prompt for Veo: its checker also scans negatives, and terms
      // like "extra limbs" can themselves trip the filter. Veo handles quality
      // well without it.
    }),
  },
};

export const DEFAULT_REEL_MODEL = "seedance";

/** Resolve a user-selected reel model id to its catalog entry; falls back to default. */
export function reelModelForId(id) {
  return REEL_MODELS[id] || REEL_MODELS[DEFAULT_REEL_MODEL];
}

// ── Image generation models (image-to-image edit) ───────────────────────────
// USER-selectable models for the ad-image tools (edit_image, generate_ad,
// compose_images, replicate_ad). All take the SAME shape — { prompt, image_urls[] }
// → { images: [{ url }] } — so they're drop-in across every image tool; the only
// per-model difference is defaultParams. Default nano-banana (best at product
// identity + short in-image text). Slugs overridable per-model via env. Verified
// against Fal: seedream/v4/edit and flux-pro/kontext/max/multi both accept
// image_urls. The LLM never picks; the user does in the composer.
// maxRefs = the practical ceiling on input reference images. The one real
// footgun: Flux Kontext's multi endpoint is built for ~2 images, so a 3+ product
// generate_ad or a replicate_ad (reference + 2 elements) would degrade. Nano
// Banana and Seedream handle several; Nano Banana is the safe high-capacity pick.
export const IMAGE_GEN_MODELS = {
  nanobanana: {
    id: "nanobanana",
    label: "Nano Banana",
    short: "Nano Banana",
    desc: "Gemini · product + text",
    tier: 2,
    maxRefs: 8,
    slug: process.env.IMAGE_MODEL_NANOBANANA || NANOBANANA_EDIT_SLUG,
    defaultParams: { num_images: 1 },
  },
  seedream4: {
    id: "seedream4",
    label: "Seedream 4",
    short: "Seedream 4",
    desc: "ByteDance · value",
    tier: 1,
    maxRefs: 6,
    slug: process.env.IMAGE_MODEL_SEEDREAM || "fal-ai/bytedance/seedream/v4/edit",
    defaultParams: { num_images: 1 },
  },
  fluxkontext: {
    id: "fluxkontext",
    label: "Flux Kontext Max",
    short: "Flux Kontext",
    desc: "Black Forest · top fidelity",
    tier: 3,
    maxRefs: 2,
    slug: process.env.IMAGE_MODEL_FLUX || "fal-ai/flux-pro/kontext/max/multi",
    defaultParams: {},
  },
};

export const DEFAULT_IMAGE_MODEL = "nanobanana";

/** Resolve a user-selected image-gen model id to its catalog entry; falls back to default. */
export function imageModelForId(id) {
  return IMAGE_GEN_MODELS[id] || IMAGE_GEN_MODELS[DEFAULT_IMAGE_MODEL];
}

/**
 * Pick the image-gen model for one edit call, deterministically from the call's
 * reference-image count — no AI.
 *   - Auto ("auto"/empty) → Nano Banana (best general: high ref capacity + strong
 *     in-image text).
 *   - Manual → the user's pick, UNLESS it can't handle the ref count (Flux at 3+),
 *     in which case fall back to Nano Banana and return a note the caller can
 *     surface. This is the footgun guard: a wrong manual pick degrades gracefully
 *     instead of producing a warped multi-product image.
 *
 * @param {Object} args
 * @param {number} [args.refCount] number of input reference images for this call
 * @param {string} [args.model] user-selected image model id, or "auto"
 * @returns {{ entry: object, note?: string }}
 */
export function resolveImageModel({ refCount = 1, model } = {}) {
  if (!model || model === "auto") {
    return { entry: IMAGE_GEN_MODELS[DEFAULT_IMAGE_MODEL] };
  }
  const entry = imageModelForId(model);
  if ((entry.maxRefs || 1) >= refCount) return { entry };
  const fallback = IMAGE_GEN_MODELS[DEFAULT_IMAGE_MODEL];
  return {
    entry: fallback,
    note:
      `${entry.label} handles about ${entry.maxRefs} reference image` +
      `${entry.maxRefs === 1 ? "" : "s"}; this needs ${refCount}. ` +
      `Used ${fallback.label} instead.`,
  };
}

/**
 * Resolve an op to its { slug, defaultParams }. Throws on an unknown op so a
 * typo fails loudly at the call site rather than silently hitting the wrong
 * model. Reels do NOT go through here — they resolve via reelModelForId().
 * @param {"edit"|"remove_bg"|"upscale"|"inpaint"|"segment"} op
 */
export function modelForOp(op) {
  const entry = IMAGE_MODELS[op];
  if (!entry) {
    throw new Error(`[fal/models] Unknown op: ${op}`);
  }
  return entry;
}
