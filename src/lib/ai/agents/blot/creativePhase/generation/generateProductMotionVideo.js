/**
 * generateProductMotionVideo — build an AI product-motion video for ONE box.
 *
 * The "living product photo": generate the ad image with the normal engine, then
 * animate that exact frame into a short vertical clip (a gentle push-in / parallax,
 * NOT narrative UGC). The generated still is the seed frame, so the clip is the
 * same designed scene, moving. Copy comes from the still's generation.
 *
 * v1 has NO burned-in hook text (owner decision 2026-07-31): the hook lives in the
 * ad's primary text + headline, like most DTC video ads. A deterministic text
 * compositor is a later slice.
 *
 * Returns { videoAssetId, generatedCopy, fallbackImageAssetId } on success. On a
 * VIDEO failure after the image succeeded, returns fallbackImageAssetId + copy so
 * the caller can honestly degrade to a single image instead of failing the box.
 * Returns { error } only when even the image couldn't be produced.
 */

import { generateOneCreative } from "./generateOneCreative";
import { saveImageToAssets } from "@/services/assets/saveImageToAssets";
import { saveVideoToAssets } from "@/services/assets/saveVideoToAssets";
import { renderVideo } from "@/lib/ads/creative/renderVideo";
import { APPROVED_FRAME_MOTION } from "@/playbooks/videoAdPlaybook";

/**
 * Deterministic motion — a "living product photo", not a story. Still not LLM-authored,
 * so every product-motion clip moves the same restrained way and the creative variety
 * stays in the generated scene.
 *
 * ⚠️ IT NOW LIVES IN THE PLAYBOOK, not here. Two reasons. It was a local constant
 * reading "the camera slowly pushes in", which is exactly the shot the chat path had
 * just been fixed to refuse — so the plan side was quietly still producing the thing we
 * had banned, and a push-in crops the product out of its own last frame. And a second
 * copy of "what an acceptable motion is" is a copy that drifts: the playbook is the one
 * authority, and its tests assert this motion passes its own bar.
 */
export const PRODUCT_MOTION_PROMPT = APPROVED_FRAME_MOTION;

const MOTION_DURATION_SEC = 5;

/**
 * @param {Object} args
 * @param {Object} args.baseArgs - generateOneCreative args for this box.
 * @param {string} args.planId
 * @param {string} args.userId
 * @param {Object} args.supabase
 * @param {Object} [args.meter]
 * @returns {Promise<{videoAssetId?: string, fallbackImageAssetId?: string, generatedCopy?: Object, error?: string}>}
 */
export async function generateProductMotionVideo({ baseArgs, planId, userId, supabase, meter = null }) {
  const adIndex = baseArgs?.adIndex;

  // 1. Generate the ad image (the seed frame). CLEAN + VERTICAL:
  //   - suppressOverlayText: no model-rendered text on the frame (it warps as the
  //     clip animates and there's no in-video text hook — the message rides in the
  //     ad's copy).
  //   - aspectRatio 9:16: generate the frame already vertical so the reel's 9:16
  //     output doesn't crop a square frame's sides.
  let gen;
  try {
    gen = await generateOneCreative({
      ...baseArgs,
      directedOverlayText: null,
      suppressOverlayText: true,
      aspectRatio: "9:16",
    });
  } catch (err) {
    return { error: `image_gen_threw: ${err?.message || "unknown"}` };
  }
  if (gen?.error || !gen?.imageResult?.ok) {
    // Carry the instruction so a failed clip is as diagnosable as a failed image.
    return { error: gen?.error || gen?.imageResult?.error || "image_gen_failed", instruction: gen?.instruction || null };
  }
  const generatedCopy = gen.generatedCopy || {};

  // Persist the still first — it's both the clip's seed and the honest fallback
  // if the video step fails.
  const savedImg = await saveImageToAssets({
    imageUrl: gen.imageResult.url,
    fileName: `motion-${String(planId).slice(0, 8)}-ad${adIndex}-frame`,
    userId,
    supabase,
    category: "lifestyle",
    sourceUrl: gen.imageResult.url,
    generationPrompt: gen.instruction || null,
  });
  const fallbackImageAssetId = savedImg?.success ? savedImg.data.id : null;

  // 2. Animate the frame into a clip.
  let reel;
  try {
    // Through renderVideo, the one door to a video model (see its header).
    //
    // ⚠️ The approval for THIS path lives on the FRAME, not on the motion. The still
    // was drafted and okayed by the owner through the picture gate a moment ago, and
    // the motion is a fixed silent push-in that adds no content and makes no claim —
    // so passing the constant satisfies the gate honestly, the same way an upscale or
    // a ratio reframe is exempt for images. Do NOT copy this shortcut for a clip that
    // introduces a new scene or any spoken words: that content was never approved,
    // and renderVideo's `scene` and `ugc` intents exist for it.
    reel = await renderVideo({
      intent: "motion",
      approvedPrompt: PRODUCT_MOTION_PROMPT,
      imageUrl: gen.imageResult.url,
      durationSec: MOTION_DURATION_SEC,
      // A living product photo is SILENT — a slow push-in, no dialogue/music. Off
      // by design AND to avoid the generated-audio content check that false-flags
      // benign product scenes ("Output audio has sensitive content", seen live).
      generateAudio: false,
      meter,
    });
  } catch (err) {
    return { fallbackImageAssetId, generatedCopy, error: `video_gen_threw: ${err?.message || "unknown"}` };
  }
  if (!reel?.ok || !reel?.url) {
    return { fallbackImageAssetId, generatedCopy, error: reel?.error || "video_gen_failed" };
  }

  // 3. Persist the clip to the library as a first-class video asset.
  const savedVid = await saveVideoToAssets({
    videoUrl: reel.url,
    fileName: `motion-${String(planId).slice(0, 8)}-ad${adIndex}`,
    userId,
    supabase,
    description: "AI product-motion video",
    sourceUrl: reel.url,
  });
  if (!savedVid?.success || !savedVid?.data?.id) {
    return { fallbackImageAssetId, generatedCopy, error: savedVid?.error || "video_save_failed" };
  }

  return { videoAssetId: savedVid.data.id, generatedCopy, fallbackImageAssetId };
}
