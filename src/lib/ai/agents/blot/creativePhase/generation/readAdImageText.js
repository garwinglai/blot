/**
 * readAdImageText — look at a finished ad and report the words printed on it.
 *
 * The box only started recording its own overlay text recently, so every ad made
 * before that has no record and "keep the words" had nothing to keep. But the
 * words are not actually lost: they are right there in the picture, and the
 * model that redraws the ad can already see.
 *
 * Reading them back is one small vision call, and its output feeds the exact
 * same path a stored record does (directedOverlayText), so a recovered line
 * produces the same quality of ad as a remembered one.
 *
 * WHY A MISREAD IS SAFE HERE: the result is never used silently. It is shown to
 * the user on the redraw card, in quotes, as the thing they are choosing to
 * keep. If this call reads "25% Off" where the image says "25% OFF", they see
 * the wrong string before anything is generated and pick something else. The
 * human check is what makes an OCR-shaped step acceptable in a product that
 * otherwise refuses to guess at user copy.
 *
 * Returns { text, callouts, reassurance } or null. Null on any failure, on a timeout, or
 * on an image with no words — all of which correctly mean "no keep option".
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai";

const TIMEOUT_MS = 20000;

export const adImageTextSchema = z.object({
  has_text: z
    .boolean()
    .describe("Whether this image has any words printed ON it (ignore the product's own packaging and labels)."),
  text: z
    .string()
    .max(80)
    .optional()
    .describe(
      "The MAIN headline printed on the image, transcribed EXACTLY: same words, same order, same "
      + "capitalization, same punctuation. If it is set across several lines, join them with single "
      + "spaces into one line. Omit if there is no headline.",
    ),
  callouts: z
    .array(z.string().max(40))
    .max(2)
    .optional()
    .describe(
      "Short benefit labels sitting beside the product (e.g. \"MACHINE WASHABLE\"), transcribed "
      + "exactly. Omit if there are none.",
    ),
  // ⚠️ WAS `cta`. This reads text OUT of an already-rendered ad, and ads rendered before
  // 2026-09-09 really do carry a drawn button — so the description still catches one. What
  // changes is where it goes next: regenerateAdMedia replays it as a line of fine print,
  // which is how an old ad sheds its dead button the first time it is regenerated.
  reassurance: z
    .string()
    .max(40)
    .optional()
    .describe(
      "The small line low in the frame, if there is one — a reassurance, an offer, or the label "
      + "on a button — transcribed exactly. Omit if there is nothing there.",
    ),
});

const PROMPT =
  "Transcribe the words printed on this ad image.\n\n"
  + "Read only text that was ADDED to the image as ad copy: a headline, small benefit labels, a "
  + "button. Do NOT transcribe text that belongs to the product itself (packaging, labels, tags, "
  + "logos on the product) or anything in the background of the photograph, like a sign or a book "
  + "spine. If the only words you can see are on the product, that counts as no text.\n\n"
  + "Transcribe exactly what is written. Do not correct spelling, do not change capitalization, do "
  + "not tidy the wording, and never write a line that would fit the ad instead of the one that is "
  + "actually there. If you cannot read something clearly, set has_text false rather than guessing "
  + "— a wrong transcription gets printed onto the next version of this ad.";

/**
 * @param {string} imageUrl - the current ad image
 * @returns {Promise<{text: string|null, callouts: string[], reassurance: string|null}|null>}
 */
export async function readAdImageText(imageUrl) {
  if (!imageUrl) return null;
  try {
    const call = generateObjectWithFallback("chat", {
      schema: adImageTextSchema,
      messages: [{
        role: "user",
        content: [{ type: "text", text: PROMPT }, { type: "image", image: imageUrl }],
      }],
      // Transcription, not composition. Anything above 0 invites the model to
      // improve the line it is supposed to be copying.
      temperature: 0,
    });
    // Cleared once the race settles. A 20s timer left armed on every call keeps
    // the event loop busy long after the answer landed.
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("read_ad_image_text_timeout")), TIMEOUT_MS);
    });
    const { object } = await Promise.race([call, timeout]).finally(() => clearTimeout(timer));

    if (!object?.has_text) return null;
    const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
    const text = str(object.text);
    const reassurance = str(object.reassurance);
    const callouts = (Array.isArray(object.callouts) ? object.callouts : [])
      .map(str).filter(Boolean).slice(0, 2);
    // has_text true with nothing transcribed is a contradiction, not a result.
    if (!text && !reassurance && callouts.length === 0) return null;
    return { text, callouts, reassurance };
  } catch (err) {
    console.warn("[readAdImageText] failed:", err?.message);
    return null;
  }
}
