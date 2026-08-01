/**
 * describeProvidedVideo — give Blot a content read on a video the user shared.
 *
 * describeProvidedImages routes videos AWAY from the image vision tier (Claude
 * can't take video). Without a read, a shared video reaches the model as a bare
 * "a video exists" row — so Blot binds it drop_in (correct) but writes the ad's
 * copy blind, unable to say what the clip shows or which angle it leads with.
 *
 * This watches the clip on the router's `video` chain (Gemini — the one place a
 * video is actually watched, same chain as analyzeVideoCreative) and returns a
 * COMPACT description: what it depicts, the angle it leads with, whether it
 * carries on-screen text. That feeds the shared-images block so the ad's copy
 * matches the video's content. It is NOT a critique (that's critique_creative) —
 * just enough for Blot to write copy that fits the clip.
 *
 * INLINE ONLY (Gemini's ~20MB request cap, same as analyzeVideoCreative). Above
 * the cap or on any failure it returns nulls — the caller keeps the neutral
 * "a video exists" row and Blot falls back to writing copy without the read.
 */

import { generateTextWithFallback } from "@/lib/ai/core/router";
import { MAX_INLINE_VIDEO_BYTES } from "@/lib/ai/agents/blot/simple/analyzeVideoCreative";

const SYSTEM_PROMPT = [
  "You are prepping a video a user shared for their ad campaign. You are watching the actual video: frames, on-screen text, and audio.",
  "Report ONLY these three lines, nothing else:",
  "DEPICTS: 10-20 words on what the video shows and what it sells.",
  "LEADS_WITH: the single angle or benefit the video leads with (a few words), or NONE if there isn't a clear one.",
  "TEXT_OVERLAY: yes if marketing/headline text is burned into the video, otherwise no.",
  "Be concrete about what you SAW. Do not add commentary or a critique.",
].join("\n");

function parseLine(text, label) {
  const m = new RegExp(`^\\s*${label}:\\s*(.+)$`, "im").exec(text || "");
  return m ? m[1].trim() : null;
}

/**
 * @param {{url: string, mimeType?: string}} video
 * @returns {Promise<{depicts: string|null, leads_with: string|null, has_text_overlay: boolean, describe_failed?: boolean}>}
 */
export async function describeProvidedVideo({ url, mimeType } = {}) {
  const NEUTRAL = { depicts: null, leads_with: null, has_text_overlay: false };
  if (!url) return NEUTRAL;

  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`fetch ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    // Too big to read inline (or empty) — stay neutral. Blot still knows a video
    // exists and binds it drop_in; it just writes copy without the content read.
    if (!bytes.length || bytes.length > MAX_INLINE_VIDEO_BYTES) return NEUTRAL;

    const { text } = await generateTextWithFallback("video", {
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Describe this video for ad copy." },
            { type: "file", data: bytes.toString("base64"), mediaType: mimeType || "video/mp4" },
          ],
        },
      ],
    });

    const depicts = parseLine(text, "DEPICTS");
    const leadsRaw = parseLine(text, "LEADS_WITH");
    const overlay = parseLine(text, "TEXT_OVERLAY");
    return {
      depicts: depicts || null,
      leads_with: leadsRaw && !/^none$/i.test(leadsRaw) ? leadsRaw : null,
      has_text_overlay: /^y/i.test(overlay || ""),
    };
  } catch (err) {
    console.warn("[describeProvidedVideo] read failed:", err?.message);
    return { ...NEUTRAL, describe_failed: true };
  }
}
