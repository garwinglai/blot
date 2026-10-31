/**
 * read_campaign with action look_at_ads — let Blot actually LOOK at the ads currently running.
 *
 * Why this exists: the pinned campaign context lists each live ad's copy, its metrics,
 * and a Meta CDN image URL. The model cannot open a URL, so every judgment about the
 * creative itself — what the image shows, whether three ads look like the same ad,
 * what a fresh angle would even contrast with — was inference from a filename and a
 * CTR. That is the exact moment a creative refresh goes wrong: you cannot propose a
 * genuinely different direction without seeing what is already there.
 *
 * critique_creative covers the other case (a creative the OWNER shared, from their
 * asset library). This one covers what is live on Meta, resolved by ad id.
 *
 * The bytes ride to the chat model as `media` parts via toModelOutput — the same
 * mechanism critique_creative and page with action read use — so execute() stays small and
 * the SSE stream stays lean.
 */

import { tool } from "ai";
import { z } from "zod";
import { getAd } from "@/services/meta/ads/read";
import { resolveCreativeFrames } from "@/services/meta/ads/resolveCreativeFrames";
import { sniffImageMime } from "@/lib/ads/creative/sniffImageMime";

const MAX_ADS = 4; // a refresh needs the current field, not the whole account
const MAX_IMAGES = 6; // global frame budget across the requested ads
const FETCH_TIMEOUT_MS = 15_000;
const MAX_BYTES = 10 * 1024 * 1024;

const LOOK_PROMPT = [
  // Some of these are video posters, labelled per image below — so don't promise "actual
  // images" up front, or Blot will describe motion it never saw.
  "These are the creatives on this campaign, as they exist on Meta right now. Each is labelled with its ad; a video ad shows its thumbnail.",
  "Read them as a direct-response strategist sizing up what has already been shown to this audience:",
  "- What each one argues, and the hook it leads with.",
  "- What they have in common — same setting, same composition, same colour story, same face. Sameness across the set is what fatigue actually looks like to a scroller who has seen all of them.",
  "- Which visual territory is unoccupied, and would read as genuinely new rather than a recolour.",
  "Use this to ground what you propose next. Cite what you SEE, never what you assume from the ad names or metrics.",
].join("\n");

async function fetchBytes(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`fetch ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error("image too large");
    return buf;
  } finally {
    clearTimeout(timer);
  }
}

export function createViewRunningCreativeTool(context = {}) {
  const { metaAccessToken, hasCampaignContext } = context || {};
  // Per-request store: the heavy bytes never pass through the execute return.
  const cache = new Map();
  let callSeq = 0;

  return tool({
    description:
      "LOOK at the ads currently running on this campaign — the actual images, not their copy or metrics. " +
      "Pass the ad ids from the campaign context (each ad is listed with its id). Use this BEFORE proposing " +
      "a creative refresh or new angle: you cannot judge whether an idea is genuinely different from what " +
      "is live without seeing what is live. Also use it when the owner asks what their ads look like, why " +
      "they might be fatiguing, or how a new concept would compare. Videos are not covered — this reads " +
      "image and carousel creatives.",
    inputSchema: z.object({
      ad_ids: z
        .array(z.string())
        .min(1)
        .max(MAX_ADS)
        .describe(`Meta ad ids from the campaign context, up to ${MAX_ADS}. Pick the ads that matter — the spenders, the fatiguing one, the winner you'd vary.`),
      focus: z
        .string()
        .optional()
        .describe("What you're trying to work out by looking, in a few words (e.g. 'are these all the same shot', 'what's missing'). Optional."),
    }),
    execute: async ({ ad_ids, focus }) => {
      if (!hasCampaignContext) {
        return { ok: false, reason: "Open one of your campaigns first and I can look at its ads." };
      }
      if (!metaAccessToken) {
        return { ok: false, reason: "Connect Meta and I can pull up the live creatives." };
      }

      const callId = `view-${++callSeq}`;
      const ids = [...new Set(ad_ids)].slice(0, MAX_ADS);
      const seen = [];
      const images = [];
      const missed = [];

      for (const adId of ids) {
        if (images.length >= MAX_IMAGES) break;
        try {
          const ad = await getAd(metaAccessToken, adId);
          // getAd already resolved the creative — hand it over rather than refetching.
          const rich = await resolveCreativeFrames(
            metaAccessToken,
            { creativeId: ad?.creativeId, accountId: ad?.accountId },
            { maxFrames: 3, creative: ad?.creative },
          );
          // A video ad has no stills. Its poster frame is still the only thing that can
          // be looked at, and on a video-heavy account showing nothing would make this
          // tool useless — so fall back to the thumbnail, clearly labelled as one.
          const isVideo = Boolean(rich?.videoId);
          const urls = rich?.frames?.length
            ? rich.frames
            : isVideo && rich?.thumbnailUrl
              ? [rich.thumbnailUrl]
              : [];

          if (!urls.length) {
            missed.push({ ad_id: adId, name: ad?.name || null, reason: isVideo ? "video ad with no thumbnail to look at" : "no image found on the creative" });
            continue;
          }
          let added = 0;
          for (const url of urls) {
            if (images.length >= MAX_IMAGES) break;
            try {
              const bytes = await fetchBytes(url);
              // Meta serves JPEGs from .png paths. Declaring the wrong type 400s the
              // whole turn, so trust the bytes and skip anything we can't identify.
              const mimeType = sniffImageMime(bytes);
              if (!mimeType) {
                missed.push({ ad_id: adId, name: ad?.name || null, reason: "that creative is in a format I can't view" });
                continue;
              }
              images.push({ adId, name: ad?.name || adId, bytes, mimeType, isPoster: isVideo });
              added += 1;
            } catch {
              missed.push({ ad_id: adId, name: ad?.name || null, reason: "the image wouldn't load" });
            }
          }
          // Nothing usable came back — don't report it as seen.
          if (!added) continue;
          seen.push({
            ad_id: adId,
            name: ad?.name || null,
            status: ad?.status || null,
            headline: rich.headline || rich.title || null,
            media_type: isVideo ? "video" : "image",
            frames: added,
            ...(isVideo && { note: "you're seeing its thumbnail, not the video" }),
          });
        } catch (err) {
          console.warn("[read_campaign with action look_at_ads] failed:", adId, err?.message);
          missed.push({ ad_id: adId, reason: "I couldn't open that ad on Meta." });
        }
      }

      if (!images.length) {
        cache.set(callId, { failed: true, reason: missed[0]?.reason || "I couldn't open those creatives." });
        return { ok: false, call_id: callId, reason: missed[0]?.reason || "I couldn't open those creatives.", missed };
      }

      cache.set(callId, { images, focus: focus || null });
      return { ok: true, call_id: callId, viewed: seen, ...(missed.length && { missed }) };
    },
    // What the MODEL sees: the creatives themselves, each labelled with its ad so
    // Blot can talk about them by name instead of "the second image".
    toModelOutput: ({ output }) => {
      const r = cache.get(output?.call_id);
      if (!r || r.failed) {
        return {
          type: "content",
          value: [{ type: "text", text: r?.reason || output?.reason || "Could not open those creatives." }],
        };
      }
      const value = [
        { type: "text", text: r.focus ? `${LOOK_PROMPT}\nYou're looking specifically to answer: ${r.focus}` : LOOK_PROMPT },
      ];
      for (const img of r.images) {
        // Say plainly when it's a poster frame — Blot must never claim to have watched a
        // video it only saw one frame of. For a real read of a video, use critique_creative.
        const label = img.isPoster
          ? `Ad: ${img.name} [${img.adId}] — VIDEO ad. This is its thumbnail, NOT the video. Judge the still, and say so if the owner asks what happens in the video.`
          : `Ad: ${img.name} [${img.adId}]`;
        value.push({ type: "text", text: label });
        value.push({ type: "media", data: img.bytes.toString("base64"), mediaType: img.mimeType });
      }
      return { type: "content", value };
    },
  });
}
