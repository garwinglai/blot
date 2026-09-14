/**
 * Is this "offer" actually one of the angles being tested?
 *
 * ⚠️ Why it matters: the offer is campaign-wide by design (renderOfferDirective
 * lands it in every ad's copy), while an angle is the one thing meant to
 * distinguish one ad from its siblings. Passed as an offer, an angle stops
 * being a variable and becomes a constant — every ad ends up arguing the same
 * thing, and the test can't teach the owner anything, without ever failing
 * loudly.
 *
 * ⚠️ This detects, it does not decide. A real campaign-wide promotion can also
 * be one ad's headline, and that is a legitimate campaign — so this returns
 * the match and the caller tells the owner, per the no-hard-blocks rule. Being
 * wrong here costs one sentence of explanation; blocking would cost a real offer.
 */

// Words too common to make two phrases "the same claim". Deliberately short —
// this is about distinctive overlap, not grammar.
const NOISE = new Set([
  "the", "a", "an", "and", "or", "if", "your", "you", "we", "our", "is", "are", "for",
  "to", "of", "on", "in", "it", "that", "this", "with", "get", "back", "them", "their",
  "dont", "doesnt", "wont", "not", "no", "yes", "all", "any", "so", "but", "then",
]);

/** Distinctive words, lowercased and depunctuated. */
export function distinctiveWords(text) {
  return [
    ...new Set(
      String(text || "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 2 && !NOISE.has(w)),
    ),
  ];
}

/**
 * The angle this offer is really just restating, or null.
 *
 * @param {string} offerDescription
 * @param {Array<{label?: string, hook?: string, buyer_reason?: string}>} angles
 * @param {number} [threshold] share of the offer's distinctive words an angle must carry
 * @returns {{ index: number, label: string, overlap: number }|null}
 */
export function offerMatchesAngle(offerDescription, angles, threshold = 0.6) {
  const offerWords = distinctiveWords(offerDescription);
  // Too short to judge. "20% off" shares nothing with anything and should never
  // trip this; a two-word offer is a promotion, not a restated angle.
  if (offerWords.length < 3) return null;

  let best = null;
  (Array.isArray(angles) ? angles : []).forEach((angle, index) => {
    // The angle's own words — label and hook are what the owner named it by.
    const angleText = [angle?.label, angle?.angle_label, angle?.hook].filter(Boolean).join(" ");
    const angleWords = new Set(distinctiveWords(angleText));
    if (angleWords.size === 0) return;
    const shared = offerWords.filter((w) => angleWords.has(w)).length;
    const overlap = shared / offerWords.length;
    if (overlap >= threshold && (!best || overlap > best.overlap)) {
      best = { index, label: angle?.label || angle?.angle_label || `ad ${index + 1}`, overlap };
    }
  });
  return best;
}
