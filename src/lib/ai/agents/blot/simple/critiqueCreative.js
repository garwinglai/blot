/**
 * critique_creative — lets Blot give REAL feedback on a creative the owner shares,
 * image or video.
 *
 * Why this exists: the shared-image vision pass (describeProvidedImages) is a
 * ROUTER, not a critic. It answers "is this ad-ready, can I seed from it" in a
 * 6-field schema — ad_ready, image_kind, background, and ~15 words of `depicts`.
 * When the owner asked "here's my ad, what do you think?", Blot answered off that
 * and sounded informed about an ad it had never actually looked at. This tool is
 * the other job: open the creative and judge it.
 *
 * The two media paths are deliberately different:
 *   IMAGE — the bytes ride to the CHAT model as a `media` part via toModelOutput,
 *     so Blot sees the actual pixels. No description middleman, no lossy handoff.
 *     (ai@6 + @ai-sdk/anthropic render `media` parts as image blocks — same
 *     mechanism inspect_website uses for screenshot tiles.)
 *   VIDEO — Claude can't take video, so analyzeVideoCreative watches it on Gemini
 *     and hands back text. That IS a handoff, and the prompt says so, so Blot
 *     doesn't claim to have watched it itself.
 *
 * execute() returns small JSON for the UI; toModelOutput() carries the heavy
 * bytes, so the SSE stream stays lean.
 */

import { tool } from "ai";
import { z } from "zod";
import { resolveAssetMedia } from "@/services/assets/resolveAssetUrls";
import { meterForLLM } from "@/lib/billing/credits";
import { sniffImageMime } from "@/lib/ads/creative/sniffImageMime";
import { analyzeVideoCreative } from "./analyzeVideoCreative";

const IMAGE_PROMPT = [
  "The owner shared this creative and wants your read on it. You are looking at the actual image.",
  "Judge it as a direct-response strategist, for a scrolling paid-social feed on a phone:",
  "- What it argues, and whether that lands in the first beat.",
  "- Hierarchy: what the eye hits first, and whether that's the right thing.",
  "- Legibility at thumbnail size — headline size, contrast, text over busy areas.",
  "- Whether the product is actually clear.",
  "- Anything that reads as cheap, cluttered, or off-brand.",
  "Cite what you SEE, not generic advice. Lead with the single change that would help most. If it's good, say so plainly and don't pad.",
].join("\n");

async function fetchBytes(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`fetch ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

export function createCritiqueCreativeTool(context = {}) {
  const { supabase, userId } = context;
  // Per-request cache keyed by asset_id: holds the heavy payload so toModelOutput
  // can attach it without it ever passing through the execute return (UI-visible).
  const cache = new Map();

  return tool({
    description:
      "Look at a creative the owner shared and give real feedback on it. Use this whenever they ask what you think of an ad, image, or video they attached — 'how's this ad', 'any feedback', 'is this good', 'what would you change'. Works for both images and videos. Pass the asset id from the shared-images list. This is the ONLY way you can actually see a creative well enough to critique it: without it you are working from a one-line classification, so do NOT give design or hook feedback on an attached creative without calling this first.",
    inputSchema: z.object({
      asset_id: z.string().describe("The asset id of the creative to review, from the shared-images list."),
      goal: z
        .string()
        .optional()
        .describe("What the owner wants your read on, in a few words (e.g. 'the hook', 'does it work muted'). Optional."),
    }),
    execute: async ({ asset_id, goal }) => {
      if (!supabase || !userId) return { ok: false, reason: "Authentication required." };
      try {
        const media = (await resolveAssetMedia(supabase, userId, [asset_id]))[asset_id];
        if (!media?.url) {
          return { ok: false, asset_id, reason: "I couldn't find that creative in your library." };
        }

        const bytes = await fetchBytes(media.url);

        if (media.isVideo) {
          const result = await analyzeVideoCreative({
            bytes,
            mimeType: media.mimeType,
            goal,
            // Token-billed router call, not a unit-billed image action.
            meter: meterForLLM(context, "critique"),
          });
          cache.set(asset_id, result.ok ? { kind: "video", analysis: result.analysis } : { failed: true, reason: result.reason });
          return result.ok
            ? { ok: true, asset_id, media_type: "video", reviewed: true }
            : { ok: false, asset_id, media_type: "video", reason: result.reason };
        }

        // The stored mime_type comes from the browser's guess at upload time. If it
        // disagrees with the actual bytes the chat model rejects the whole request
        // with an unretryable 400, so the bytes decide.
        const mimeType = sniffImageMime(bytes);
        if (!mimeType) {
          cache.set(asset_id, { failed: true, reason: "That file isn't an image format I can look at." });
          return { ok: false, asset_id, reason: "That file isn't an image format I can look at." };
        }

        cache.set(asset_id, { kind: "image", bytes, mimeType, goal: goal || null });
        return { ok: true, asset_id, media_type: "image", reviewed: true };
      } catch (err) {
        console.warn("[critique_creative] failed:", asset_id, err?.message);
        cache.set(asset_id, { failed: true, reason: "I couldn't open that creative." });
        return { ok: false, asset_id, reason: "I couldn't open that creative." };
      }
    },
    // What the MODEL sees. For an image this is the image itself — the whole point.
    // For a video it's Gemini's read, labeled as such so Blot doesn't overclaim.
    toModelOutput: ({ output }) => {
      const r = cache.get(output?.asset_id);
      if (!r || r.failed) {
        return {
          type: "content",
          value: [{ type: "text", text: r?.reason || output?.reason || "Could not open that creative." }],
        };
      }
      if (r.kind === "video") {
        return {
          type: "content",
          value: [
            {
              type: "text",
              text: [
                "VIDEO REVIEW. You cannot watch video yourself — this is a frame-by-frame read from a model that can (it saw every second plus the audio).",
                "Give the owner the substance in your own voice. Do not say you watched it; do not invent details that aren't below.",
                "",
                r.analysis,
              ].join("\n"),
            },
          ],
        };
      }
      return {
        type: "content",
        value: [
          { type: "text", text: r.goal ? `${IMAGE_PROMPT}\nThey specifically asked about: ${r.goal}` : IMAGE_PROMPT },
          { type: "media", data: r.bytes.toString("base64"), mediaType: r.mimeType },
        ],
      };
    },
  });
}
