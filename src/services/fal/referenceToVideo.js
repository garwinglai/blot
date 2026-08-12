/**
 * Reference-to-video — build a NEW shot around the real product.
 *
 * ## Why this exists alongside generateReel
 *
 * `generateReel` animates one starting frame, so the product in the clip is only
 * accurate if it was already accurate in that frame. That works for "push in on the
 * approved ad" and nothing else: it cannot put the product somewhere it has never
 * been photographed. Reference-to-video takes the product as a tracked REFERENCE
 * and generates the scene around it, which is what makes "the pad in a styled
 * living room" or "someone setting it down on the floor" possible with the real
 * product instead of a convincing lookalike.
 *
 * ## The two ways to pass a reference
 *
 *   imageUrls — the simple case. Addressed in the prompt as @Image1, @Image2.
 *               One product photo, maybe the logo. This is the default for ads.
 *   elements  — identity LOCK. Each element is a frontal image plus 1-3 more
 *               angles, addressed as @Element1. Costlier in inputs but holds a
 *               face or an object across shots, which is what a recurring AI
 *               presenter needs.
 *
 * ⚠️ The prompt must NAME its references (@Image1 / @Element1). A prompt that
 * describes the product in words instead of pointing at it gets a generated
 * lookalike — the exact failure this function exists to avoid — so callers are
 * responsible for writing the reference tokens in.
 *
 * @param {Object} args
 * @param {string[]} [args.imageUrls] — simple references, @Image1 onward
 * @param {Array<{frontal_image_url: string, reference_image_urls: string[]}>} [args.elements]
 * @param {string} args.prompt — the shot, naming its references
 * @param {number} [args.durationSec] — 3-10, default 5
 * @param {string} [args.aspectRatio] — "9:16" (default) | "1:1" | "16:9"
 * @returns {Promise<{ok: true, url: string, model: string} | {ok: false, error: string, suggestion: string}>}
 */

import { runFalOp, extractVideoUrl } from "./run";
import { REFERENCE_VIDEO_MODEL } from "./models";

// Matches generateReel: just under Vercel's 5-minute ceiling so a clip can finish
// in-turn while this is still synchronous.
const REFERENCE_VIDEO_TIMEOUT_MS = 290_000;

/**
 * The longest clip this path can actually deliver, measured rather than chosen.
 *
 * ⚠️ 10 SECONDS DOES NOT FIT, and it fails in the most expensive way possible: Fal renders
 * the clip and bills us, the request dies at the ceiling, and the user is refunded and told
 * to try again — so a retry pays twice for nothing. Live 2026-08-12 a 10s reference clip hit
 * the full 290000ms and died.
 *
 * The arithmetic leaves no room to just raise the number: the route's hard limit is 300s
 * (maxDuration in api/chat/stream), this timeout is 290s, and the download, the ffmpeg text
 * burn and the upload all still have to happen INSIDE the same request after the model
 * returns. 5s is proven; anything longer needs the Fal queue + webhook this file's callers
 * already anticipate, which is the real unlock and a separate build.
 */
export const MAX_SYNCHRONOUS_DURATION_SEC = 5;

export async function referenceToVideo({
  imageUrls = [],
  elements = [],
  prompt,
  durationSec,
  aspectRatio,
  timeoutMs,
  meter,
} = {}) {
  const images = (Array.isArray(imageUrls) ? imageUrls : []).filter(Boolean);
  const els = (Array.isArray(elements) ? elements : []).filter((e) => e?.frontal_image_url);

  if (images.length === 0 && els.length === 0) {
    return {
      ok: false,
      error: "No reference for the video.",
      suggestion: "Pass the product photo as a reference so the clip shows the real product.",
    };
  }
  if (!prompt || !prompt.trim()) {
    return { ok: false, error: "No shot direction.", suggestion: "Describe the shot, naming its references." };
  }
  if (prompt.length > REFERENCE_VIDEO_MODEL.maxPromptChars) {
    return {
      ok: false,
      error: "That shot direction is too long for the video model.",
      suggestion: `Keep it under ${REFERENCE_VIDEO_MODEL.maxPromptChars} characters.`,
    };
  }

  // Fal counts elements + reference images together. Over the ceiling it rejects
  // the whole call, so fail here with a clear reason rather than paying for a 4xx.
  const inputCount = images.length + els.reduce((n, e) => n + 1 + (e.reference_image_urls?.length || 0), 0);
  if (inputCount > REFERENCE_VIDEO_MODEL.maxInputs) {
    return {
      ok: false,
      error: `Too many references for one clip (${inputCount}).`,
      suggestion: `The model takes at most ${REFERENCE_VIDEO_MODEL.maxInputs} images in total. Drop the least important ones.`,
    };
  }

  const result = await runFalOp({
    op: "reference_reel",
    slug: REFERENCE_VIDEO_MODEL.slug,
    input: REFERENCE_VIDEO_MODEL.buildInput({ imageUrls: images, elements: els, prompt, durationSec, aspectRatio }),
    timeoutMs: timeoutMs || REFERENCE_VIDEO_TIMEOUT_MS,
    maxRetries: 0, // slow and billed per second; never silently re-bill a timeout
    meter,
  });
  if (!result.ok) return result;

  const url = extractVideoUrl(result.data);
  if (!url) {
    return { ok: false, error: "The video service returned no clip.", suggestion: "Try again in a moment." };
  }
  return { ok: true, url, model: REFERENCE_VIDEO_MODEL.id };
}
