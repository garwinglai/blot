/**
 * Feature flag for the unified creative build (BLOT-ADAPTIVE-CAMPAIGN-BUILD.md §5).
 *
 * ON routes the generate-all gear through buildCohortCreatives — bounded-concurrency
 * fan-out, per-box provided-image modes, and NO pre-approved-seed requirement (it
 * builds the first ads too). It is the one-shot: a single chat confirmation emits
 * the plan brief, seeds the ad boxes from the agreed angles, and builds every
 * creative — no separate "Build the ads" step, no creative-phase conversation.
 *
 * DEFAULT ON (2026-07-02) — the one-shot is dogfood-validated and is now the live
 * flow for everyone. This is a one-line kill switch mirroring
 * ADAPTIVE_STRATEGIST_ENABLED: set UNIFIED_CREATIVE_BUILD_ENABLED="false" to force
 * the legacy two-step (propose_plan_document → "Build the ads" → creative-phase
 * conversation), which stays as the fallback until the two-step code is deleted.
 */
export function isUnifiedCreativeBuildEnabled() {
  return process.env.UNIFIED_CREATIVE_BUILD_ENABLED !== "false";
}

/**
 * Build-time CAROUSEL generation (Slice 6) — the DEFAULT path.
 *
 * Lets buildCohortCreatives generate a multi-card carousel for a box whose angle
 * recommends `carousel` — N distinct card images from the product seed, assembled
 * into `cards[]`. Drives `carouselGenEnabled` in the format decider's eligibility,
 * so Blot can weigh carousel as a real, buildable format and produce it.
 *
 * DEFAULT ON (2026-08-01) — this is Blot's actual path, not a flag to flip. The
 * ask-first gate means Blot always confirms with the user before generating, so
 * there's no runaway spend. CAROUSEL_GEN_ENABLED="false" is an emergency kill
 * switch only.
 */
export function isCarouselGenEnabled() {
  return process.env.CAROUSEL_GEN_ENABLED !== "false";
}

/**
 * AI product-motion video GENERATION (Slice 4) — the DEFAULT path.
 *
 * Lets buildCohortCreatives generate a video for a box whose angle recommends
 * `video` even when the user shared no clip: generate the ad image, then animate
 * it into a short "living product photo" clip (generateReel). Drives
 * `aiMotionEnabled` in the format decider's eligibility, so Blot can weigh video
 * as a buildable format and produce it.
 *
 * DEFAULT ON (2026-08-01) — Blot's actual path. The ask-first gate means Blot
 * asks the user for their own clip before generating one, so it only spends the
 * Fal reel credit ($/clip, ~1-5 min) after the user okays it. AI_MOTION_ENABLED
 * ="false" is an emergency kill switch only. v1 has no burned-in hook text (the
 * hook rides in the ad copy).
 */
export function isAiMotionEnabled() {
  return process.env.AI_MOTION_ENABLED !== "false";
}

/**
 * Rotating AD LAYOUTS on the campaign image prompt (see lib/ads/creative/adLayouts.js).
 *
 * ON gives each ad's on-image headline a NAMED position — banner, sticker, lower
 * third, corner badge — rotated on ad_index. OFF restores the previous single
 * line ("add the text somewhere legible"), which measured as a catalog
 * photograph with the words tucked in rather than a direct-response ad.
 *
 * Only fires when the ad actually HAS on-image text and only in the campaign
 * path's "direct" mode, so an ad with no headline, and every chat-path
 * generation, is byte-for-byte unchanged either way.
 *
 * DEFAULT ON (2026-08-06) — mirrors CAROUSEL_GEN_ENABLED. Set
 * AD_LAYOUTS_ENABLED="false" to revert.
 */
export function isAdLayoutsEnabled() {
  return process.env.AD_LAYOUTS_ENABLED !== "false";
}

/**
 * ART DIRECTOR — one LLM call writes each ad's image prompt (artDirectAd.js),
 * instead of assembling it from a staging technique and a layout both chosen by
 * `adIndex % n`. The identity lock and the verbatim text strings stay
 * deterministic; composition, setting, light and type placement become the
 * model's call.
 *
 * DEFAULT OFF while we compare it against the template on real products. A
 * failed or slow call already falls back to the template, so turning this on is
 * additive rather than a swap. Set AD_ART_DIRECTOR_ENABLED="true" to try it.
 */
export function isArtDirectorEnabled() {
  return process.env.AD_ART_DIRECTOR_ENABLED === "true";
}

/**
 * CANVAS EDIT DIRECTOR — one LLM call that reads what someone typed in the
 * canvas editor, looks at the image, and writes the instruction (see
 * directCanvasEdit.js). OFF routes back to the keyword-matched template, which
 * gets the brand palette onto text and nothing else.
 *
 * Default ON: the thing it replaces produced bare type dropped across a photo,
 * which is worse than the ads the same editor is used to open.
 */
export function isCanvasEditDirectorEnabled() {
  return process.env.CANVAS_EDIT_DIRECTOR_ENABLED !== "false";
}
