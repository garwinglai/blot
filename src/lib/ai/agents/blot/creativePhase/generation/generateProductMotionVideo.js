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
 * The words for the clip, in the order a reel says them: hook, then the proof, then the ask.
 *
 * Taken from the copy the still generation already produced, so the video argues exactly
 * what the ad argues — rather than a second, differently-worded claim invented for the
 * overlay. Deduped and capped at three: a five-second clip cannot read more than that, and
 * planPlates would only squeeze them all thinner.
 */
export function adLines(copy) {
  const candidates = [copy?.headline, copy?.primary_text, copy?.description, copy?.cta_text];
  const seen = new Set();
  const out = [];
  for (const raw of candidates) {
    const line = String(raw || "").trim();
    // Primary text is a paragraph; take its first sentence, which is the hook.
    const first = line.split(/(?<=[.!?])\s/)[0]?.trim() || line;
    if (!first || first.length > 60) continue;
    const key = first.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(first);
    if (out.length === 3) break;
  }
  return out;
}

/**
 * The shot to render, from the scene the OWNER approved.
 *
 * ⚠️ Trimmed of the render tail. The stored scene is a full image-generation prompt and ends
 * in crop and hex-code plumbing ("Vertical 9:16 crop, no watermark"), which is meaningless
 * to a video model and eats the 2500-character budget reference-to-video allows. The scene
 * itself is what was approved; the tail is machinery.
 */
export function shotFromScene(scene, fallback, motion = null) {
  const text = String(scene || "").trim();
  if (!text) return fallback;
  const action = String(motion || "").trim();
  const cut = text.search(/Strong contrast and one clear focal point|Vertical 9:16 crop|Square 1:1 crop/);
  const body = (cut > 0 ? text.slice(0, cut) : text).trim();
  // Name the references so the model tracks the real product instead of inventing a
  // lookalike — referenceToVideo's header is explicit that a prompt which only DESCRIBES
  // the product gets a generated one.
  // ⚠️ THE ACTION GOES FIRST. Sending the image prompt alone produced a beautiful static
  // scene with a slow camera pull — the model had no action to perform, so it performed a
  // camera move. Leading with what happens, and demoting the composition to the setting it
  // happens in, is the whole fix.
  const named = action
    ? `@Image1 is the real product and must appear exactly as shown. ${action} `
      + `The setting: ${body}`
    : `@Image1 is the real product and must appear exactly as shown. ${body}`;
  return named.slice(0, 2400);
}


/**
 * @param {Object} args
 * @param {Object} args.baseArgs - generateOneCreative args for this box.
 * @param {string} args.planId
 * @param {string} args.userId
 * @param {Object} args.supabase
 * @param {Object} [args.meter]
 * @returns {Promise<{videoAssetId?: string, fallbackImageAssetId?: string, generatedCopy?: Object, error?: string}>}
 */
export async function generateProductMotionVideo({ baseArgs, planId, userId, supabase, meter = null, existingCopy = null }) {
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
  // ⚠️ FALL BACK TO THE COPY ALREADY ON THE AD. The refresh path passes skipCopy:true on
  // purpose — a media-only regenerate keeps the words the owner already has — so
  // gen.generatedCopy is null there. Live 2026-08-12 that meant adLines({}) returned nothing
  // and the clip rendered with NO TEXT, silently, because a burn with no lines is a no-op.
  // The copy was never missing; it was on the creative rather than in this result.
  const generatedCopy = gen.generatedCopy || existingCopy || {};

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

  const productPhoto = (baseArgs?.productImageUrls || []).filter(Boolean)[0] || null;
  const shot = shotFromScene(
    baseArgs?.approvedScene?.scene,
    PRODUCT_MOTION_PROMPT,
    baseArgs?.approvedScene?.motion,
  );
  const brandAccent = baseArgs?.brandKit?.visual?.colors?.[0] || null;

  // 2. Build the clip AROUND the real product.
  //
  // ⚠️ THIS USED TO ANIMATE THE STILL ABOVE, and that is why campaign videos were moving
  // posters. Dogfooded 2026-08-12: five seconds in which the camera drifted a little and
  // the dog turned its head, at 716x1284 because image-to-video inherits its seed frame's
  // shape. Clean, on-brand, product-accurate — and it demonstrated nothing, which for a
  // format that costs 40x a still is the whole problem.
  //
  // Reference-to-video generates the scene with the product as a TRACKED REFERENCE, so the
  // clip can show an action, comes out at the 9:16 the placement wants, and the product
  // cannot drift out of itself. Same path the chat reel already uses.
  //
  // The still above is still worth its ~$0.04: it carries generatedCopy (the ad's headline
  // and primary text) and it is the honest fallback if this step fails. It is ALSO passed as
  // a second reference, so the clip inherits the look the owner approved rather than
  // inventing a new one.
  let reel;
  try {
    // Through renderVideo, the one door to a video model (see its header).
    //
    // ⚠️ THE APPROVED TEXT *IS* THE SHOT. The owner read this scene and said go, and it was
    // drafted knowing it would be a clip (propose_ad_scenes takes media_format and locks a
    // video ad to one continuous action, product whole at the end, no lettering). So the
    // gate is satisfied by the thing they actually approved, not by a constant standing in
    // for it. That is stricter than the old shortcut, which approved a still and then ran a
    // motion nobody had read.
    reel = await renderVideo({
      intent: "scene",
      approvedPrompt: shot,
      // @Image1 is the real product, @Image2 is the approved look.
      referenceImageUrls: [productPhoto, gen.imageResult.url].filter(Boolean),
      aspectRatio: "9:16",
      durationSec: MOTION_DURATION_SEC,
      // The ad's words, burned on after the model rather than asked of it.
      lines: adLines(generatedCopy),
      ...(brandAccent ? { textColor: brandAccent } : {}),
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
    // ⚠️ The BYTES when the words were burned on: the composed clip only exists in memory,
    // and reel.url still points at the without-text original. Passing the url here would
    // save a clip with no text on it and nothing would look broken.
    ...(reel.textBurned && reel.buffer ? { videoBuffer: reel.buffer } : { videoUrl: reel.url }),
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
