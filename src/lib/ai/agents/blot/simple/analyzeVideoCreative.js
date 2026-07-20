/**
 * analyzeVideoCreative — the ONE place a video creative is actually watched.
 *
 * Claude can't take video (Anthropic accepts images and PDFs only), so unlike a
 * still — which rides to the chat model as a `media` part and is seen natively —
 * a video has to be read by a model that can open it and handed back as text.
 * Gemini samples ~1 fps with the full audio track and per-second timestamps, so
 * a 30s ad is genuinely watched end to end, not sampled at the thumbnail.
 *
 * Routed through the router's `video` chain (Gemini only — see modelRegistry) so
 * a fallback can never land on a model that would silently ignore the video part
 * and describe an ad it never saw.
 *
 * INLINE ONLY for now: Gemini's request cap is ~20MB, so bytes go in as a base64
 * file part. A 30s 1080p ad is typically 5-15MB and fits. Above the cap we return
 * a plain reason instead of a guess — uploading to Google's Files API (which adds
 * an async PROCESSING→ACTIVE poll) is the follow-up that lifts this to 100MB.
 */

import { generateTextWithFallback } from "@/lib/ai/core/router";

// Gemini's inline request ceiling is ~20MB; leave headroom for the prompt.
export const MAX_INLINE_VIDEO_BYTES = 18 * 1024 * 1024;

const SYSTEM_PROMPT = [
  "You are a direct-response creative strategist reviewing a video ad. You are watching the actual video: frames, on-screen text, pacing, and audio.",
  "",
  "Judge it the way paid social actually works — most of the audience sees it muted, in a scrolling feed, and decides in the first two seconds:",
  "- HOOK: what happens in the first 3 seconds, and would it stop a scroll? Be specific about what is on screen.",
  "- CLARITY MUTED: with sound off, is the product and the offer understandable? Is there on-screen text, and is it legible at phone size?",
  "- PACING: where does it drag or lose attention? Cite timestamps.",
  "- MESSAGE: what does it actually argue, and is that argument landing?",
  "- CTA: is there one, when does it appear, and is it clear?",
  "",
  "Be concrete and honest. Cite what you SAW at which timestamp — never generic advice that would apply to any video. If something is genuinely good, say so plainly and move on; do not pad. If the video is unreadable or not an ad, say that instead of inventing a critique.",
].join("\n");

/**
 * @param {{bytes: Buffer, mimeType: string, goal?: string, meter?: Function}} args
 * @returns {Promise<{ok: true, analysis: string} | {ok: false, reason: string}>}
 */
export async function analyzeVideoCreative({ bytes, mimeType, goal, meter }) {
  if (!bytes?.length) return { ok: false, reason: "That video came back empty — I couldn't open it." };
  if (bytes.length > MAX_INLINE_VIDEO_BYTES) {
    const mb = Math.round(bytes.length / (1024 * 1024));
    return {
      ok: false,
      reason: `That video is ${mb}MB and I can only review videos up to about 18MB right now. A shorter cut or a lower-bitrate export will go through.`,
    };
  }

  const ask = goal
    ? `Review this video ad. The owner specifically wants your read on: ${goal}`
    : "Review this video ad.";

  try {
    const { text } = await generateTextWithFallback("video", {
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: ask },
            { type: "file", data: bytes.toString("base64"), mediaType: mimeType || "video/mp4" },
          ],
        },
      ],
      meter,
    });
    const analysis = (text || "").trim();
    if (!analysis) return { ok: false, reason: "The review came back empty. Try again in a moment." };
    return { ok: true, analysis };
  } catch (err) {
    console.warn("[analyzeVideoCreative] video read failed:", err?.message);
    return { ok: false, reason: reasonForReadFailure(err) };
  }
}

/**
 * Blame the right thing. A provider outage, an exhausted quota, or a depleted
 * billing account is NOT the user's file — telling them to re-export a perfectly
 * good MP4 sends them chasing a fix that can't work. (Caught live: Gemini
 * billing was empty and Blot advised re-exporting an H.264 MP4.) Only claim the
 * file might be at fault when nothing says otherwise.
 */
export function reasonForReadFailure(err) {
  const msg = String(err?.message || "").toLowerCase();
  const providerDown =
    /quota|billing|credit|rate.?limit|429|prepayment|exceeded|api key|permission|unauthenticated|401|403|404|503|overloaded|unavailable|not available|no longer available|not found|deprecated|model/.test(msg);
  return providerDown
    ? "I couldn't reach the model that watches video just now, so I haven't seen your clip. That's on my side, not your file. Try again in a bit."
    : "I couldn't read that video. If it isn't an MP4, MOV, or WebM, re-exporting as an MP4 usually fixes it.";
}
