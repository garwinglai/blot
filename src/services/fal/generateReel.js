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
 * The user picks which model (Seedance / Kling / Veo) in the composer; each has a
 * different input schema, resolved + mapped via the REEL_MODELS catalog.
 *
 * @param {Object} args
 * @param {string} args.imageUrl — the starting frame (product/keyframe)
 * @param {string} args.prompt — motion direction ("camera slowly pushes in, product rotates")
 * @param {number} [args.durationSec] — 5 (default) | 10. Each model formats it to its own schema.
 * @param {string} [args.endImageUrl] — optional end frame (Seedance/Kling) for a controlled transition.
 * @param {string} [args.model] — reel model id: "seedance" (default) | "kling3" | "veo3".
 * @param {number} [args.timeoutMs] — wall-clock ceiling; video needs minutes.
 * @returns {Promise<{ok: true, url: string, model: string} | {ok: false, error: string, suggestion: string}>}
 */

import { runFalOp, extractVideoUrl } from "./run";
import { resolveReelModel } from "./models";

// Video generation is slow (30s–several minutes). Default to just under Vercel's
// 5-min function ceiling so a single clip can complete in-turn during testing.
const REEL_TIMEOUT_MS = 290_000;

export async function generateReel({ imageUrl, prompt, durationSec, endImageUrl, model, timeoutMs, meter, generateAudio, aspectRatio } = {}) {
  if (!imageUrl) {
    return { ok: false, error: "No starting image for the reel.", suggestion: "Attach a product photo or generate a keyframe first." };
  }
  if (!prompt || !prompt.trim()) {
    return { ok: false, error: "No motion direction.", suggestion: "Describe how the shot should move." };
  }

  const { entry } = resolveReelModel({ model });
  const result = await runFalOp({
    op: "reel",
    slug: entry.slug,
    input: entry.buildInput({ imageUrl, prompt, durationSec, endImageUrl, generateAudio, aspectRatio }),
    timeoutMs: timeoutMs || REEL_TIMEOUT_MS,
    maxRetries: 0, // video is expensive + slow; don't silently re-bill on a timeout
    meter,
  });
  if (!result.ok) return result;

  const url = extractVideoUrl(result.data);
  if (!url) {
    return { ok: false, error: "The video service returned no clip.", suggestion: "Try again in a moment." };
  }
  return { ok: true, url, model: entry.id };
}
