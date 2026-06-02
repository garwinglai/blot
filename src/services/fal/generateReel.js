/**
 * Image-to-video for reel generation. Animates a single starting frame (a
 * product photo or a generated keyframe) into a short vertical clip via the
 * video model registered in models.js (Kling i2v by default).
 *
 * Synchronous by design for the TEST phase: we await fal.subscribe with a long
 * timeout so the clip comes back in-turn and we can judge quality. Production
 * will move to the Fal queue + webhook (a clip can take minutes; holding the
 * function open doesn't scale) — see BLOT-REEL-GENERATION notes.
 *
 * @param {Object} args
 * @param {string} args.imageUrl — the starting frame (product/keyframe)
 * @param {string} args.prompt — motion direction ("camera slowly pushes in, product rotates")
 * @param {string} [args.duration] — "5" | "10" (Kling). Defaults via the registry.
 * @param {string} [args.aspectRatio] — "9:16" default (reels). Override for other formats.
 * @param {number} [args.timeoutMs] — wall-clock ceiling; video needs minutes.
 * @returns {Promise<{ok: true, url: string} | {ok: false, error: string, suggestion: string}>}
 */

import { runFalOp, extractVideoUrl } from "./run";

// Video generation is slow (30s–several minutes). Default to just under Vercel's
// 5-min function ceiling so a single clip can complete in-turn during testing.
const REEL_TIMEOUT_MS = 290_000;

export async function generateReel({ imageUrl, prompt, duration, aspectRatio, timeoutMs } = {}) {
  if (!imageUrl) {
    return { ok: false, error: "No starting image for the reel.", suggestion: "Attach a product photo or generate a keyframe first." };
  }
  if (!prompt || !prompt.trim()) {
    return { ok: false, error: "No motion direction.", suggestion: "Describe how the shot should move." };
  }

  const result = await runFalOp({
    op: "reel",
    input: {
      image_url: imageUrl,
      prompt,
      ...(duration ? { duration } : {}),
      ...(aspectRatio ? { aspect_ratio: aspectRatio } : {}),
    },
    timeoutMs: timeoutMs || REEL_TIMEOUT_MS,
    maxRetries: 0, // video is expensive + slow; don't silently re-bill on a timeout
  });
  if (!result.ok) return result;

  const url = extractVideoUrl(result.data);
  if (!url) {
    return { ok: false, error: "The video service returned no clip.", suggestion: "Try again in a moment." };
  }
  return { ok: true, url };
}
