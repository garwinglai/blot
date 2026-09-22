/**
 * Every word that will be PRINTED INSIDE the picture, pulled back out of the prompt that
 * makes it.
 *
 * ⚠️ THE PICTURE IS THE ONE SURFACE WITH NO CHECK ON IT, AND IT IS WHERE THE FALSE CLAIMS
 * LANDED. `checkAngles` guards the hook, the primary text, the headline and the
 * description. The art director then writes the image prompt, and every word it decides to
 * set in the frame is a claim nobody wrote, nobody checked, and the owner never reads —
 * because it is buried inside a two-hundred-word instruction folded away behind a bar.
 *
 * Live 2026-09-22, in two of three builds, both inside a comparison table:
 *   "Auto-optimized daily"  — in the Blot column, on an ad whose own primary text says
 *                             "You approve every move". The picture promised the one thing
 *                             the product deliberately does not do.
 *   an Agency column with ✗ against "Campaign strategy", "Creative generation",
 *   "Audience optimisation" and "Reporting" — an agency does all four, that is what the
 *   retainer buys, and the Pricing row left the agency's cell EMPTY, which is the one
 *   number the ad is arguing about.
 *
 * The reader is the one person who knows it is wrong. This buyer has been pitched by
 * agencies; an ad telling them an agency does no strategy reads as a toy at the exact
 * moment they are deciding whether this thing can think.
 *
 * ⚠️ SO THE WORDS COME OUT OF THE PROMPT AND GO IN FRONT OF THE OWNER. Not a truth check —
 * nothing here can know what an agency does — but the approval stops being a formality the
 * moment the claims are the thing being approved rather than a paragraph of art direction.
 *
 * It works because the art director is already required to quote every literal it wants
 * set ("Set each quoted string exactly as written"), so the strings in the prompt ARE the
 * strings in the frame. A prompt that quotes nothing is a wordless picture, which is a
 * real and chosen outcome: it returns an empty list, not a guess.
 *
 * Pure.
 */

/** Long enough to be a sentence of art direction rather than a line of type. */
const MAX_PRINTED = 120;

/**
 * @param {string|null} imagePrompt the instruction that will make the picture
 * @param {string|null} overlayText the headline line, if one was drafted
 * @returns {string[]} every distinct line that will be set in the frame, headline first
 */
export function pictureWords(imagePrompt, overlayText = null) {
  const found = [...String(imagePrompt || "").matchAll(/"([^"]+)"/g)]
    .map((m) => m[1].trim())
    .filter((s) => s && s.length <= MAX_PRINTED);

  const lead = typeof overlayText === "string" && overlayText.trim() ? overlayText.trim() : null;
  const out = [];
  // Case-insensitively distinct: the prompt names the headline once to set it and again to
  // place it, and the same line twice reads as two lines in the frame.
  const seen = new Set();
  for (const line of [...(lead ? [lead] : []), ...found]) {
    const key = line.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line);
  }
  return out;
}
