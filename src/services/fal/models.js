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

// ── Text-to-image slugs ─────────────────────────────────────────────────────
// Deliberately NOT derived from IMAGE_NANOBANANA_TIER the way the edit slug is.
// An env flip to tier "2" would produce "fal-ai/nano-banana-2", which carries no
// entry in GEN_COSTS_USD, and an unpriced slug silently bills DEFAULT_GEN_COST
// instead of failing — an undercharge nobody sees. These two are the priced
// ones, so they are written out literally.
//
//   QUALITY ($0.15 = 150 credits) — the image a user keeps.
//   DRAFT   ($0.04 =  40 credits) — throwaway options in a picker.
//
// The split exists because of how seed manufacturing works: we generate several
// candidates and the user discards all but one. Paying the quality rate 3x to
// throw 2 away costs a Light plan 450 credits of its 13,000 for one product.
export const T2I_QUALITY_SLUG = process.env.IMAGE_MODEL_T2I || "fal-ai/nano-banana-pro";
export const T2I_DRAFT_SLUG = process.env.IMAGE_MODEL_T2I_DRAFT || "fal-ai/nano-banana";

export const IMAGE_MODELS = {
  edit: {
    slug: NANOBANANA_EDIT_SLUG,
    // nano-banana /edit takes one or more reference images + a text prompt and
    // returns edited image(s). num_images stays 1 — chat is the iteration loop
    //.
    defaultParams: { num_images: 1 },
  },
  // Text-to-image: a prompt and NO reference image. The one op that can produce
  // a picture for a business that has no product photo at all.
  generate: {
    slug: T2I_QUALITY_SLUG,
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
//
// `quality` ranks these for THE JOB WE DO — product ad creative — not for
// generic benchmark fidelity. For an ad, the axis that decides whether an image
// is usable is product identity: a warped or re-imagined product is unshippable
// no matter how beautiful the render. Nano Banana leads on identity and legible
// in-image text, which is why it ranks top here despite Flux Kontext carrying
// the stronger general-fidelity reputation. Reordering these two is a real
// product call and needs a side-by-side on actual products, not a spec sheet.
//
// `inImageText` is a HARD capability, not a preference: an ad whose concept
// depends on rendered text is broken, not merely worse, from a model that
// garbles it.
export const IMAGE_GEN_MODELS = {
  nanobanana: {
    id: "nanobanana",
    label: "Nano Banana",
    short: "Nano Banana",
    desc: "Gemini · product + text",
    tier: 2,
    maxRefs: 8,
    quality: 3,
    inImageText: true,
    slug: process.env.IMAGE_MODEL_NANOBANANA || NANOBANANA_EDIT_SLUG,
    // Only this entry can serve a text-to-image call. Seedream and Flux both
    // HAVE t2i endpoints, but neither is in GEN_COSTS_USD, and shipping an
    // unpriced slug means billing the fallback rate silently. Add the price
    // first, then the slug here.
    t2iSlug: T2I_QUALITY_SLUG,
    t2iDraftSlug: T2I_DRAFT_SLUG,
    defaultParams: { num_images: 1 },
  },
  seedream4: {
    id: "seedream4",
    label: "Seedream 4",
    short: "Seedream 4",
    desc: "ByteDance · value",
    tier: 1,
    maxRefs: 6,
    quality: 1,
    inImageText: false,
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
    quality: 2,
    inImageText: false,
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
 * own requirements — no AI.
 *
 *   - Auto ("auto"/empty) → the HIGHEST-QUALITY model that can actually serve
 *     this call. Auto leans toward quality, so the value tier is never an Auto
 *     answer; it stays available as a deliberate manual pick.
 *   - Manual → the user's pick, UNLESS it cannot meet a hard requirement (Flux at
 *     3+ refs, or a text-bearing concept on a model that garbles text). Then we
 *     substitute the best capable model and return a note the caller can surface.
 *     A wrong manual pick degrades gracefully instead of shipping a warped
 *     multi-product image or unreadable copy.
 *
 * Requirements here are HARD: exceeding maxRefs or needing in-image text does not
 * make the output worse, it makes it unusable.
 *
 * TEXT-TO-IMAGE (refCount 0) is a HARD requirement of its own: most entries here
 * only expose an /edit endpoint, which cannot run without a reference image. A
 * manual pick that has no t2i slug is substituted rather than failing, same as
 * the maxRefs and in-image-text guards.
 *
 * @param {Object} args
 * @param {number} [args.refCount] number of input reference images for this call
 * @param {boolean} [args.needsText] the concept renders text inside the image
 * @param {string} [args.model] user-selected image model id, or "auto"
 * @returns {{ entry: object, note?: string }}
 */
export function resolveImageModel({ refCount = 1, needsText = false, model } = {}) {
  const isT2I = refCount === 0;
  const canServe = (e) =>
    (e.maxRefs || 1) >= refCount
    && (!needsText || e.inImageText)
    && (!isT2I || Boolean(e.t2iSlug));
  const bestCapable = () =>
    Object.values(IMAGE_GEN_MODELS)
      .filter(canServe)
      .sort((a, b) => (b.quality || 0) - (a.quality || 0))[0]
    || IMAGE_GEN_MODELS[DEFAULT_IMAGE_MODEL];

  if (!model || model === "auto") return { entry: bestCapable() };

  const entry = imageModelForId(model);
  if (canServe(entry)) return { entry };

  const fallback = bestCapable();
  const reason = (entry.maxRefs || 1) < refCount
    ? `${entry.label} handles about ${entry.maxRefs} reference image`
      + `${entry.maxRefs === 1 ? "" : "s"}; this needs ${refCount}.`
    : isT2I && !entry.t2iSlug
      ? `${entry.label} can only edit an existing image, and there's no image to start from.`
      : `${entry.label} does not render reliable in-image text.`;
  return { entry: fallback, note: `${reason} Used ${fallback.label} instead.` };
}

/**
 * The output size, for the models that take one (Nano Banana: "1K" default, "2K", "4K"). Others
 * get nothing, since an unknown field can fail the call. On fal, Pro's 1K and 2K cost the same.
 * Pure.
 */
export function withResolution(slug, resolution) {
  return resolution && /nano-banana/.test(String(slug || "")) ? { resolution } : {};
}

/**
 * The slug to call for one text-to-image generation.
 *
 * `draft` picks the economy tier for images the user is about to choose BETWEEN
 * rather than keep — see the T2I slug comments for why that split is worth
 * having. Falls back to the registry's own generate op when an entry somehow
 * carries no t2i slug, so this can never return undefined and hit Fal with it.
 */
export function t2iSlugFor(entry, { draft = false } = {}) {
  if (draft && entry?.t2iDraftSlug) return entry.t2iDraftSlug;
  return entry?.t2iSlug || IMAGE_MODELS.generate.slug;
}

/**
 * Resolve an op to its { slug, defaultParams }. Throws on an unknown op so a
 * typo fails loudly at the call site rather than silently hitting the wrong
 * model.
 * @param {"edit"|"generate"|"remove_bg"|"upscale"} op
 */
export function modelForOp(op) {
  const entry = IMAGE_MODELS[op];
  if (!entry) {
    throw new Error(`[fal/models] Unknown op: ${op}`);
  }
  return entry;
}
