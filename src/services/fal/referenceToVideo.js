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

import { runFalOpQueued, extractVideoUrl } from "./run";
import { REFERENCE_VIDEO_MODEL } from "./models";

/**
 * How long we WAIT in-turn — not how long the render may take.
 *
 * ⚠️ These are different numbers now, and conflating them was the bug. The old 290000ms sat
 * just under the route's 300s ceiling, which meant a slow queue ran us out of request and the
 * clip was abandoned mid-render. The job is queued at Fal, so the wait is only about how long
 * the user watches a spinner: past this the render carries on without us and the sweeper
 * collects it. The remaining headroom (300s route ceiling minus this) is what pays for the
 * download, the ffmpeg text burn, the upload and the closing message.
 */
const REFERENCE_VIDEO_BUDGET_MS = 200_000;

/**
 * The longest clip the MODEL takes. Not a platform limit any more.
 *
 * ⚠️ THIS WAS 5 SECONDS FOR A DIFFERENT REASON, and the reason is gone. A 10s render used to
 * outrun the request that ordered it (290s ceiling inside a 300s route), so Fal would render
 * and bill a clip nobody could collect — the cap existed to stop us buying those. Now the job
 * is queued and handed off when the request runs out (runFalOpQueued), so a render taking six
 * minutes is collected by the sweeper instead of abandoned, and length is back to being a
 * creative decision: 5s holds one beat, 10s holds two.
 *
 * Kling O1 reference-to-video accepts 3-10s, so this is the model's own ceiling.
 */
export const MAX_DURATION_SEC = 10;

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

  const result = await runFalOpQueued({
    op: "reference_reel",
    slug: REFERENCE_VIDEO_MODEL.slug,
    input: REFERENCE_VIDEO_MODEL.buildInput({ imageUrls: images, elements: els, prompt, durationSec, aspectRatio }),
    budgetMs: timeoutMs || REFERENCE_VIDEO_BUDGET_MS,
    meter,
  });
  // ⚠️ handedOff is NOT a failure and must reach the caller intact: the clip is rendering and
  // paid for, and the handle is the only way it ever gets collected. Swallowing it into a
  // generic error is exactly how we end up paying for clips nobody receives.
  if (!result.ok) return result;

  const url = extractVideoUrl(result.data);
  if (!url) {
    return { ok: false, error: "The video service returned no clip.", suggestion: "Try again in a moment." };
  }
  return { ok: true, url, model: REFERENCE_VIDEO_MODEL.id };
}
