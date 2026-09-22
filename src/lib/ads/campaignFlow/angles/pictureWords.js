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
  /**
   * ⚠️ AND A HALF OF A LINE IS NOT A SECOND LINE. The prompt names the whole headline once
   * to write it and its two halves again to set them at different sizes, so the owner read
   * "$3,000/mo vs. $59/mo", then "$3,000/mo", then "vs. $59/mo" and had to work out that
   * the frame says it once. Longest wins; anything contained in a line already kept goes.
   */
  return out.filter((line, i) => !out.some((other, j) => (
    j !== i && other.length > line.length && other.toLowerCase().includes(line.toLowerCase())
  )));
}

/**
 * A web address in the frame that is not this advertiser's own.
 *
 * ⚠️ IT PRINTED THE WRONG DOMAIN INTO A PAID AD. Live 2026-09-22 a Blot ad was drafted with
 * "blot.so · AI that tells you what your spend actually did" set under the headline. The
 * business is blot.dev — on its product row and on its profile — and nothing on the page it
 * was written from says otherwise. The art director simply wrote a URL, and no check
 * anywhere compared one in a frame against the one on record.
 *
 * Nothing else in an ad is as cheap to get wrong or as expensive to run: every click that
 * ad buys lands nowhere, or on somebody else's site. A domain is also the one claim in a
 * picture that IS checkable against a fact, which is why this is a check and the rest of
 * what a frame says is a judgment.
 *
 * @param {string[]} lines what the frame will say
 * @param {string[]} owned every address this advertiser actually has
 * @returns {string[]} the offending lines; empty when there is nothing to check against
 */
const DOMAIN = /\b((?:[a-z0-9-]+\.)+(?:com|co|io|dev|ai|app|net|org|shop|store|so|xyz|uk|ca|au))\b/gi;
const bareHost = (u) => String(u || "").trim().toLowerCase()
  .replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[/?#]/)[0];

export function foreignDomains(lines = [], owned = []) {
  const mine = new Set((Array.isArray(owned) ? owned : []).map(bareHost).filter(Boolean));
  if (!mine.size) return [];
  return (Array.isArray(lines) ? lines : []).filter((line) => {
    const found = String(line).match(DOMAIN) || [];
    return found.some((d) => {
      const host = bareHost(d);
      // A subdomain or a deeper path of their own address is theirs.
      return ![...mine].some((own) => host === own || host.endsWith(`.${own}`));
    });
  });
}

/**
 * The words in the frame that only mean something to somebody already inside the product.
 *
 * ⚠️ THE ONE PLACE A LEXICAL CHECK ACTUALLY WORKS. The same idea applied to HOOKS fails —
 * measured 2026-09-22, the two mechanism hooks shared one word with their buyer_reason and
 * the best hook in the set shared none, so any overlap rule rejects the good line and keeps
 * the bad ones. A hook's failure is situational ("your best ad died days ago" is ordinary
 * English describing a thing only the product can see) and no word list reaches it.
 *
 * Scene words are different: they fail as NOUNS. A picture drifts back to the product's
 * status page by printing the metric names themselves, and those are a short closed list.
 * Measured on every line the dogfoods drew: 7 of 12 insider lines caught, and 0 of 17 real
 * ad lines across three businesses — including the adjacent-trade traps that a wider list
 * would have tripped on ("cold calling and prospecting", "make a strong first impression",
 * "conversion rate you can feel"). Kept deliberately tight for exactly that reason: a
 * flagged ad is redrawn, so a false positive costs a good picture.
 *
 * ⚠️ AND THE AGE BAND, which is the same failure wearing a different coat. Blot does not
 * pick ages — the plan buys Advantage+ — so a frame reading "Audience: Founders 28-45"
 * shows the product doing something it did not do, to a reader who never asked. It came
 * back in two separate runs.
 */
const INSIDER = /\b(roas|cpm|cpa|ctr|cpc|ad ?sets?|lookalikes?|retargeting|learning phase|creative fatigue|budget pacing|attribution|pixel|frequency)\b/i;
const AGE_BAND = /\b\d{2}\s*[-\u2013\u2014]\s*\d{2}\b/;

/**
 * @param {string[]} lines what the frame will say, from pictureWords
 * @returns {string[]} the offending lines, empty when the frame reads to a stranger
 */
export function insiderWords(lines = []) {
  return (Array.isArray(lines) ? lines : []).filter((l) => INSIDER.test(l) || AGE_BAND.test(l));
}
