/**
 * Look at one ad and judge it the way a direct-response strategist would.
 *
 * ⚠️ THIS IS A SIBLING OF THE `critique_creative` CHAT TOOL, NOT A REPLACEMENT,
 * AND THE DUPLICATION IS DELIBERATE. That tool hands the raw pixels to the CHAT
 * model through toModelOutput and lets Blot answer in prose, which is exactly
 * right in a conversation — the owner can push back and Blot can look again. This
 * one has to produce a structure, because its output is rendered as a list and
 * mailed as HTML to somebody who cannot ask a follow-up. Same eyes, different
 * contract. Merging them would force the chat path to answer in JSON, which is
 * the worse half of the trade.
 *
 * ⚠️ THE OBJECTIVE IS NOT A LABEL, IT IS THE STANDARD. The same image is a good
 * awareness ad and a bad sales ad. Judged without it, every creative gets graded
 * as direct response and a brand ad is told off for a missing price it was never
 * meant to carry.
 *
 * ⚠️ THE VIDEO PATH IS A DIFFERENT MODEL AND SAYS SO. Claude cannot take video,
 * so a clip is watched by Gemini, which samples about a frame a second with the
 * full audio track. That is a real viewing, not a thumbnail — but it is a
 * different pair of eyes from the image path, and the prompt is written for what
 * that model can actually see.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { createAdminClient } from "@/services/database/admin";
import { sniffImageMime } from "@/lib/ads/creative/sniffImageMime";
import { reasonForReadFailure, MAX_INLINE_VIDEO_BYTES } from "@/lib/ai/agents/blot/simple/analyzeVideoCreative";
import { identityPromptBlock } from "@/services/brand/readBusinessIdentity";
import { OBJECTIVE_OPTIONS } from "@/lib/tools/intake";

/**
 * ⚠️ NO `.max()` ON ANY STRING, AND NO `.optional()` ON ANY FIELD. Both have cost
 * real findings elsewhere in this codebase and the reasons are worth repeating.
 * Zod does not TRIM an over-long string, it REJECTS the whole object — three
 * correct findings once died because the sentences ran to 266 characters instead
 * of 200. And the structured-output modes these tiers route through require
 * `required` to list every property, so one optional field 400s the entire call.
 * Length belongs in the description, where overshooting is free.
 *
 * ⚠️ KEY ORDER IS COMMIT ORDER. `findings` and `working` are declared BEFORE
 * `summary` and `verdict`, so the model looks and reasons before it concludes.
 * Declaring the verdict first makes it commit to an answer and then assemble
 * evidence for it, which is the wrong way round and reliably produces a kinder
 * grade than the findings underneath it justify.
 */
const AdSchema = z.object({
  /**
   * ⚠️ FIRST, BECAUSE THE FRAME DECIDES EVERY FINDING UNDER IT. What KIND of ad
   * this is — a product shot, a testimonial, a founder piece to camera, a meme,
   * a before-and-after — changes what counts as a problem. Free text rather than
   * an enum for the same reason the page audit uses free text: a list we picked
   * would be the formats we thought of, imposed on the ones we did not.
   */
  ad_type: z
    .string()
    .describe("What kind of ad this is, in your own words and under 40 characters: a product shot, a testimonial, a founder to camera, a before and after, a meme, a demo, something else."),
  findings: z.array(
    z.object({
      issue: z
        .string()
        .describe("What is costing them, and why, in ONE sentence under 140 characters, citing what you actually SEE in this creative. Not generic advice that would fit any ad. Renders verbatim: plain punctuation, no em dashes, no semicolons."),
      fix: z
        .string()
        // ⚠️ THE EXAMPLE TEACHES THE REGISTER, so it must not use the jargon the
        // instructions ban. Write "the first thing people see", never "the fold".
        .describe("The specific change, in one or two sentences. Not the direction but the change: not 'strengthen the hook' but 'cut the first second of the pack shot and open on her actually using it'. Same punctuation rules, same plain words."),
      action: z
        .string()
        .describe("The change as a short instruction the owner scans in a list, UNDER 60 CHARACTERS, starting with a verb, no full stop. 'Open on the product in use, not the logo'."),
      severity: z
        .enum(["critical", "important", "minor"])
        .describe("critical: this ad will not earn its spend as it stands. important: it will run but it is leaving real money behind. minor: worth doing on the next version."),
    }),
  ).describe("Ranked worst first. Between 2 and 6. If the ad is genuinely strong, return fewer rather than padding with things that do not matter."),
  working: z
    .array(z.string())
    .describe("What this ad already gets right, one short sentence each, up to 4. Be specific and cite what you see. If there is genuinely nothing, return an empty array rather than inventing praise."),
  summary: z
    .string()
    .describe("Two or three sentences on what this ad is arguing and whether that argument lands on a phone, in a feed, at a glance. Plain punctuation, no em dashes, no semicolons."),
  verdict: z
    .enum(["ready", "fix_first", "not_ready"])
    .describe("ready: run it as is. fix_first: it will work once the findings above are addressed. not_ready: as it stands this will not earn its spend."),
});

/**
 * The bar the creative is judged against.
 *
 * ⚠️ WRITTEN FOR THE FEED, NOT FOR A DESIGN REVIEW. The audience is scrolling on
 * a phone, usually with the sound off, and deciding in under two seconds. Advice
 * that would be correct for a billboard or a website hero is wrong here, and a
 * model with no situation defaults to exactly that kind of advice.
 */
const SYSTEM = [
  "You are a direct response creative strategist reviewing one paid social ad for the business owner who paid for it.",
  "",
  "You are looking at the real creative. Judge it the way paid social actually works:",
  "- Most people see it on a phone, in a scrolling feed, muted, and decide in under two seconds.",
  "- The first beat has to earn the second one.",
  "- At thumbnail size, small type and low contrast are invisible, not subtle.",
  "",
  "How to be useful:",
  "- Cite what you actually SEE. A finding that would apply to any ad is not a finding.",
  "- Lead with the single change that would help most.",
  "- If something is genuinely good, say so plainly and briefly. Do not pad, and do not manufacture problems to look thorough.",
  "- Judge it against what the owner is trying to achieve. A brand awareness ad and a sales ad are not the same job.",
  "",
  "How to write:",
  "- Plain words. No jargon the owner would have to look up, no em dashes, no semicolons.",
  "- Never say 'above the fold' or 'hero'. Say 'the first thing people see' and 'the opening shot'.",
  "- Talk about money and attention, not about design taste.",
].join("\n");

function objectiveLine(objective) {
  const opt = OBJECTIVE_OPTIONS.find((o) => o.value === objective);
  if (!opt) return "";
  return `## WHAT THIS AD IS FOR\nThe owner is running this for ${opt.label.toLowerCase()}: ${opt.hint.toLowerCase()}. Judge it against that job, not against a generic idea of a good ad.`;
}

/** Pull the file back out of the bucket. */
async function downloadUpload(uploadPath) {
  const admin = createAdminClient();
  const { data, error } = await admin.storage.from("free-tool-uploads").download(uploadPath);
  if (error || !data) throw new Error(error?.message || "upload missing");
  return Buffer.from(await data.arrayBuffer());
}

function fail(reason) {
  return {
    status: "unreadable",
    verdict: null,
    ad_type: null,
    summary: null,
    working: [],
    findings: [],
    error: reason,
  };
}

/**
 * @param {object} args
 * @param {object} args.input        { objective, media_kind, mime_type, goal }
 * @param {object} [args.identity]   the light business read, or null
 * @param {string} args.uploadPath   bucket key of the creative
 */
export async function critiqueAdCreative({ input, identity, uploadPath, onProgress = () => {}, abortSignal }) {
  if (!uploadPath) return fail("There was no creative to look at.");

  onProgress({ step: "analysis", status: "Opening your ad" });

  let bytes;
  try {
    bytes = await downloadUpload(uploadPath);
  } catch (err) {
    console.error("[critiqueAdCreative] download failed:", err.message);
    return fail("I couldn't open that file. Try uploading it again.");
  }

  const isVideo = input?.media_kind === "video";
  const context = [objectiveLine(input?.objective), identityPromptBlock(identity)].filter(Boolean).join("\n\n");
  const ask = input?.goal
    ? `Review this ad. The owner specifically wants your read on: ${input.goal}`
    : "Review this ad.";

  if (isVideo) {
    if (bytes.length > MAX_INLINE_VIDEO_BYTES) {
      const mb = Math.round(bytes.length / (1024 * 1024));
      return fail(`That video is ${mb}MB and I can review clips up to about 18MB. A shorter cut or a lower bitrate export will go through.`);
    }
    onProgress({ step: "analysis", status: "Watching your video" });
  } else {
    // ⚠️ THE BYTES DECIDE THE MIME TYPE, NOT THE BROWSER'S GUESS AT UPLOAD TIME.
    // When the stored type disagrees with the actual file the model rejects the
    // whole request with an unretryable 400 — a .png that is really a JPEG is the
    // common case, and it fails as "I couldn't read your ad" rather than as
    // anything a person could act on.
    const sniffed = sniffImageMime(bytes);
    if (!sniffed) return fail("That file isn't an image format I can open. JPG, PNG or WEBP will work.");
    input = { ...input, mime_type: sniffed };
    onProgress({ step: "analysis", status: "Looking at your ad" });
  }

  const content = [
    { type: "text", text: [context, ask].filter(Boolean).join("\n\n") },
    isVideo
      ? { type: "file", data: bytes.toString("base64"), mediaType: input.mime_type || "video/mp4" }
      : { type: "image", image: bytes, mediaType: input.mime_type },
  ];

  try {
    const { object } = await generateObjectWithFallback(
      // ⚠️ THE `video` TIER IS GEMINI-ONLY BY DESIGN (see modelRegistry), and that
      // matters more than it looks: a fallback onto a model that cannot take video
      // would silently ignore the file part and describe an ad it never watched.
      isVideo ? "video" : "premium",
      {
        schema: AdSchema,
        system: SYSTEM,
        messages: [{ role: "user", content }],
        maxOutputTokens: 2000,
        // No account to bill. The spend is ours, bounded by the rate limits and
        // by the email verification that had to pass before this ran at all.
        unmetered: true,
        abortSignal,
      },
    );

    onProgress({ step: "analysis", status: isVideo ? "Watched your video" : "Read your ad", done: true });

    return {
      status: "ok",
      ad_type: object?.ad_type || null,
      verdict: object?.verdict || null,
      summary: object?.summary || null,
      working: object?.working || [],
      findings: object?.findings || [],
      media_kind: isVideo ? "video" : "image",
      // ⚠️ NAMED SO THE REPORT CAN SAY WHO LOOKED. A clip was watched by Gemini,
      // not by the model that judged the stills, and a report that implies one
      // pair of eyes did both is overclaiming.
      viewed_by: isVideo ? "gemini" : "claude",
      error: null,
    };
  } catch (err) {
    console.warn("[critiqueAdCreative] read failed:", err?.message);
    // reasonForReadFailure knows the difference between "your file is broken" and
    // "our provider is down", and telling someone to re-export a perfectly good
    // MP4 during an outage sends them chasing a fix that cannot work.
    return fail(isVideo ? reasonForReadFailure(err) : "I couldn't get a look at your ad just now. That's on my side, not your file. Try again in a bit.");
  }
}
