/**
 * describeProvidedImages — give Blot eyes on the images the user shared.
 *
 * The chat runtime is text-only: a user's uploaded image reaches the model as a
 * URL annotation, never as pixels (see imageAnnotations.js). So at angle time
 * Blot can't tell a finished ad from a raw product photo. This runs a single
 * vision-tier pass over the shared images and returns a structured description
 * per image — crucially whether each one is ALREADY ad-ready (a finished ad the
 * user could run as-is) vs a raw asset to build an ad around.
 *
 * That distinction drives two things downstream:
 *   - DISCUSSING: match angles to the finished ads the user already has.
 *   - BUILDING: use an ad-ready image as-is (skip Fal, save credits) instead of
 *     regenerating an ad the user already made.
 *
 * Cached by the caller (loader writes results into phase_state.provided_images
 * keyed by asset_id), so each image is described once per creative phase.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { describeProvidedVideo } from "./describeProvidedVideo";

const VISION_TIER = "vision";

// Hard cap — above this the per-call token cost balloons and the model's
// working memory frays (mirrors runCohortVisionPass's MAX_ASSETS).
const MAX_IMAGES = 12;

// Not a member of IMAGE_KINDS: the vision model must never emit it (it only
// ever sees stills). Stamped by us on the synthetic row a video gets instead
// of a vision read, so downstream can tell "video" from "unreadable image".
export const VIDEO_KIND = "video";

export const isVideoAsset = (i) =>
  i?.isVideo === true
  || i?.is_video === true
  || i?.fileType === "video"
  || !!i?.mimeType?.startsWith("video/")
  || !!i?.mime_type?.startsWith("video/");

export const IMAGE_KINDS = [
  "finished_ad",   // composed ad: product + headline/marketing text baked in
  "product_photo", // clean product shot, no ad text
  "lifestyle",     // product in a real-world scene, no ad text
  "graphic",       // logo, pattern, or text-only graphic
  "other",
];

const ProvidedImagesSchema = z.object({
  images: z.array(
    z.object({
      index: z.number().int().describe("0-based index matching the order shown"),
      ad_ready: z
        .boolean()
        .describe("True ONLY if this is already a finished, runnable ad — composed with marketing text/headline, not just a clean product photo."),
      image_kind: z.enum(IMAGE_KINDS),
      has_text_overlay: z.boolean().describe("True if marketing/headline text is composed into the image."),
      background: z
        .enum(["none", "clean", "busy"])
        .describe(
          "Background of the PRODUCT for use as a generation seed: 'none' = already a cutout (transparent) or seamless pure white; 'clean' = plain/simple studio backdrop, product clearly isolated; 'busy' = cluttered or real-world scene that would bleed into a generated ad and should be removed first. For ad-ready images this is informational only.",
        ),
      depicts: z.string().describe("10-20 words: what's shown and what it sells."),
      leads_with: z
        .string()
        .nullable()
        .describe("If a finished ad, the angle/benefit it leads with (e.g. 'cost vs disposables'). Null for raw assets."),
    }),
  ),
});

const SYSTEM_PROMPT = [
  "You are prepping the images a user shared for their ad campaign. For EACH image, decide whether it is already a finished, ad-ready creative the user could run as-is, or a raw asset to build an ad around.",
  "",
  "AD-READY (ad_ready=true) means a COMPOSED AD: the marketing message is built into the image — a headline or sales text overlaid, an offer, a designed layout. A clean product shot on white, a lifestyle photo, or a bare logo is NOT ad-ready, even if it's beautiful.",
  "",
  "For each image also report:",
  "- image_kind: finished_ad | product_photo | lifestyle | graphic | other",
  "- has_text_overlay: is marketing/headline text composed into the image?",
  "- background: judge the PRODUCT's separability for use as a generation seed. 'none' = already a transparent cutout or seamless pure white; 'clean' = plain/simple studio backdrop, product clearly isolated; 'busy' = cluttered or real-world scene that would bleed into a newly generated ad and should be removed first. (Informational for finished ads.)",
  "- depicts: 10-20 words on what's shown and what it sells",
  "- leads_with: if it's a finished ad, the angle/benefit it leads with; null otherwise",
  "",
  "Be conservative on ad_ready — when unsure, it's NOT ad-ready. Output is consumed by code; index every image by its 0-based position in the order shown.",
].join("\n");

/**
 * @param {Array<{asset_id: string, url: string}>} images
 * @returns {Promise<Array<{asset_id, ad_ready, image_kind, has_text_overlay, depicts, leads_with}>>}
 */
export async function describeProvidedImages(images) {
  const usable = (Array.isArray(images) ? images : []).filter((i) => i?.asset_id && i?.url);

  // MIME GUARD. The image vision tier takes `type: "image"` parts only — handing
  // it a .mp4 url errors or returns garbage. Videos are routed to the router's
  // `video` chain (Gemini) instead: describeProvidedVideo watches the clip and
  // fills depicts/leads_with/has_text_overlay so Blot can write copy that matches
  // the video's content. The video still stays IN the catalog and is never
  // described as a static or bound as one; ad_ready stays false so no image path
  // ever picks it up (video binds drop_in deterministically by mime). A read that
  // fails or is too big degrades to null content — Blot writes copy without it.
  // Deep visual feedback still goes through critique_creative, not this pass.
  const videos = usable.filter(isVideoAsset);
  const valid = usable.filter((i) => !isVideoAsset(i)).slice(0, MAX_IMAGES);
  const videoRows = await Promise.all(
    videos.map(async (v) => {
      const content = await describeProvidedVideo({ url: v.url, mimeType: v.mimeType || v.mime_type });
      return {
        asset_id: v.asset_id,
        ad_ready: false,
        image_kind: VIDEO_KIND,
        has_text_overlay: content.has_text_overlay === true,
        background: null,
        depicts: content.depicts || null,
        leads_with: content.leads_with || null,
        is_video: true,
      };
    }),
  );
  if (valid.length === 0) return videoRows;

  const parts = [
    { type: "text", text: `Analyze these ${valid.length} image(s), numbered in order:` },
  ];
  valid.forEach((img, i) => {
    parts.push({ type: "text", text: `Image ${i}:` });
    parts.push({ type: "image", image: img.url });
  });

  try {
    const { object } = await generateObjectWithFallback(VISION_TIER, {
      schema: ProvidedImagesSchema,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: parts }],
    });
    const rows = Array.isArray(object?.images) ? object.images : [];
    return [...videoRows, ...valid.map((img, i) => {
      const r = rows.find((x) => x.index === i) || {};
      return {
        asset_id: img.asset_id,
        ad_ready: r.ad_ready === true,
        image_kind: IMAGE_KINDS.includes(r.image_kind) ? r.image_kind : "other",
        has_text_overlay: r.has_text_overlay === true,
        background: ["none", "clean", "busy"].includes(r.background) ? r.background : null,
        depicts: typeof r.depicts === "string" ? r.depicts : null,
        leads_with: typeof r.leads_with === "string" ? r.leads_with : null,
      };
    })];
  } catch (err) {
    console.warn("[describeProvidedImages] vision pass failed:", err?.message);
    // Degrade, don't break: return neutral rows so the caller still caches a
    // result (no ad_ready claims it can't back up) and doesn't re-run forever.
    return [...videoRows, ...valid.map((img) => ({
      asset_id: img.asset_id,
      ad_ready: false,
      image_kind: "other",
      has_text_overlay: false,
      background: null,
      depicts: null,
      leads_with: null,
      describe_failed: true,
    }))];
  }
}
