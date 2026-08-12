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
    // (see BLOT-IMAGE-STUDIO-BUILD.md "Results per request").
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
    // ⚠️ aspect_ratio is the OUTPUT canvas, not a crop. Hardcoding 9:16 letterboxed
    // every square product photo into black bars top and bottom — verified live on
    // the Ellie Pad, and unusable as a feed ad. The caller measures the frame and
    // passes its own ratio; 9:16 is only the fallback when it cannot be measured.
    buildInput: ({ imageUrl, prompt, durationSec, endImageUrl, generateAudio, aspectRatio }) => ({
      image_url: imageUrl,
      prompt,
      resolution: process.env.REEL_SEEDANCE_RESOLUTION || "720p",
      aspect_ratio: aspectRatio || "9:16",
      duration: durationSec || DURATION_DEFAULT_SEC,
      // Default on for the user composer; callers can force off (product-motion
      // clips are silent, and audio triggers a content-policy check on the
      // generated audio track that false-flags benign product scenes).
      generate_audio: generateAudio !== false,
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
    buildInput: ({ imageUrl, prompt, durationSec, endImageUrl, generateAudio }) => ({
      start_image_url: imageUrl,
      prompt,
      duration: String(durationSec || DURATION_DEFAULT_SEC),
      generate_audio: generateAudio !== false,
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
    buildInput: ({ imageUrl, prompt, durationSec, generateAudio }) => ({
      image_url: imageUrl,
      prompt,
      duration: (durationSec || DURATION_DEFAULT_SEC) >= 8 ? "8s" : "6s",
      aspect_ratio: "9:16",
      resolution: "1080p",
      generate_audio: generateAudio !== false,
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

// ── Reference-to-video (product-accurate motion) ────────────────────────────
// A DIFFERENT capability to the three above, not another entry in that list.
// Image-to-video animates ONE frame, so the product is only right if it was
// already right in the frame you fed it. Reference-to-video takes the product (and
// a person, a logo, a scene still) as tracked REFERENCES and builds a new shot
// around them — which is how you get "the pad in a styled living room" or "someone
// setting it down" with the real product rather than a lookalike.
//
// Its input contract is unlike the i2v models — named references addressed from
// inside the prompt as @Image1 / @Element1 — so it gets its own op rather than
// being bent into buildInput({ imageUrl }).
//
// Schema verified against the Fal OpenAPI 2026-08-12:
//   prompt          required, max 2500 chars, references written as @Image1/@Element1
//   image_urls      string[]  — simple references
//   elements        [{ frontal_image_url, reference_image_urls[1..3] }] — locked identity
//   duration        STRING "3".."10" (default "5")
//   aspect_ratio    "16:9" | "9:16" | "1:1" (default 16:9 — we default 9:16 for feed)
//   no negative_prompt, no cfg_scale (unlike the Kling i2v entry above)
export const REFERENCE_VIDEO_MODEL = {
  id: "kling-o1-ref",
  label: "Kling O1 Reference",
  slug: process.env.REEL_MODEL_KLING_REF || "fal-ai/kling-video/o1/reference-to-video",
  // Fal's own limit: elements + reference images + start frame must not exceed 7.
  maxInputs: 7,
  maxPromptChars: 2500,
  buildInput: ({ imageUrls, elements, prompt, durationSec, aspectRatio }) => ({
    prompt,
    duration: String(durationSec || DURATION_DEFAULT_SEC),
    aspect_ratio: aspectRatio || "9:16",
    ...(imageUrls?.length ? { image_urls: imageUrls } : {}),
    ...(elements?.length ? { elements } : {}),
  }),
};


/**
 * Ranking for Auto. A rank for ordering, never a score to combine with anything.
 *
 * KLING LEADS, not Veo, even though Veo has the stronger realism reputation —
 * same reasoning that puts Nano Banana above Flux Kontext in the image catalog.
 * Auto picks the best model for THIS job, and the job is a 5-second 9:16 product
 * clip watched on a phone in a feed. Two things decide it:
 *
 *   1. Veo refuses work the others accept. Its separate TEXT content-checker
 *      false-flags benign product scenes ("dog settles onto the pet bed") that
 *      Seedance and Kling pass cleanly. For an ads tool a refusal is worse than
 *      slightly less photorealism — you can ship a good clip, you cannot ship no
 *      clip. `auto_fix` softens this but carries its own risk: it silently
 *      rewrites the prompt, so a flagged generation can come back charged and
 *      off-brief.
 *   2. Cost lands on the user, not just on us. Credits are derived from COGS, so
 *      at ~$2.00 a clip Veo exhausts a Light plan's entire monthly budget in five
 *      videos; Kling at ~$0.84 gives around twelve. A user who runs dry after two
 *      campaigns reads that as Blot being stingy.
 *
 * Veo stays one click away for anyone who wants maximum realism on a hero clip.
 * If a side-by-side on real products shows Veo clearly ahead, flip these numbers.
 */
const REEL_QUALITY = { kling3: 3, veo3: 2, seedance: 1 };

/** Resolve a user-selected reel model id to its catalog entry; falls back to default. */
export function reelModelForId(id) {
  return REEL_MODELS[id] || REEL_MODELS[DEFAULT_REEL_MODEL];
}

/**
 * Pick the reel model for one generation.
 *
 *   - Auto ("auto"/empty) → the highest-realism model. Auto leans toward quality,
 *     and on video the gap between tiers is the most VISIBLE difference a user
 *     sees in the whole product.
 *   - Manual → the user's pick.
 *
 * Before this existed, "auto" simply missed the REEL_MODELS lookup and fell
 * through to the default — so the video Auto toggle in the composer did nothing
 * at all, silently.
 *
 * @param {Object} args
 * @param {string} [args.model] user-selected reel model id, or "auto"
 * @returns {{ entry: object }}
 */
export function resolveReelModel({ model } = {}) {
  if (!model || model === "auto") {
    const best = Object.keys(REEL_MODELS)
      .sort((a, b) => (REEL_QUALITY[b] || 0) - (REEL_QUALITY[a] || 0))[0];
    return { entry: REEL_MODELS[best] || REEL_MODELS[DEFAULT_REEL_MODEL] };
  }
  return { entry: reelModelForId(model) };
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
 * model. Reels do NOT go through here — they resolve via reelModelForId().
 * @param {"edit"|"generate"|"remove_bg"|"upscale"} op
 */
export function modelForOp(op) {
  const entry = IMAGE_MODELS[op];
  if (!entry) {
    throw new Error(`[fal/models] Unknown op: ${op}`);
  }
  return entry;
}
