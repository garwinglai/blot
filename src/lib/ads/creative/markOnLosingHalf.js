/**
 * On a split before/after ad, whose half is the advertiser's mark standing on?
 *
 * ⚠️ THE AD SAID BLOT IS THE OLD WAY. Twice now. On 2026-08-17 a before/after came
 * back as one panel headed "THE OLD WAY" carrying the advertiser's own logo, and the
 * register was rewritten to say "The advertiser's name and mark belong to the
 * product's half alone". On 2026-08-19 it happened again: the scene read
 *
 *   LEFT HALF — headed "By hand" ... RIGHT HALF — headed "With Blot" ...
 *   Blot logo small in the bottom-left corner.
 *
 * and the render did exactly as told. So the mark sat under the sticky-note chaos, on
 * the half the ad exists to argue against. Nothing is misrendered, which is why no
 * validity gate caught it and why a human reviewer approves it: the picture is
 * beautiful and the argument is backwards.
 *
 * The rule was prose in a long brief, and prose has now lost this exact fight twice.
 * This file is the third fix and it is mechanical, in the shape the invented-figure
 * chain in artDirectAd already uses: detect in the written scene, re-direct once, and
 * correct deterministically if it survives.
 *
 * ## Why a fixed side, rather than working out which half is which
 *
 * Reading which half is the product's means parsing prose — finding "With Blot" and
 * deciding which of LEFT/RIGHT governs it — and a parser that is wrong puts the mark
 * on the losing half with confidence, which is the bug. So the convention is fixed
 * instead: the old way is the LEFT half, the product is the RIGHT half, the mark sits
 * on the right. That is how before/after reads in every language this ships in, and
 * with the side settled the check is just "is the mark on the left".
 *
 * Pure — no IO, fully unit-testable.
 */

/** The registers whose frame is genuinely two fields. Both menus name them this way. */
export function isSplitRegister(name) {
  return typeof name === "string" && name.toLowerCase().includes("before / after");
}

// The mark, however the art director refers to it. The business name is added by the
// caller, because "Blot" appearing in a heading ("With Blot") is not the mark itself.
const MARK_WORDS = ["logo", "wordmark", "brand mark", "the mark"];

const LEFT = /\b(?:bottom|lower|top|upper|mid|middle)?[\s-]?left\b|\bleft[\s-]?(?:hand\s)?(?:corner|edge|side|panel|half)\b/i;
const RIGHT = /\b(?:bottom|lower|top|upper|mid|middle)?[\s-]?right\b|\bright[\s-]?(?:hand\s)?(?:corner|edge|side|panel|half)\b/i;

/**
 * ⚠️ SENTENCES, NOT A CHARACTER WINDOW, and the first version got this wrong in a way
 * worth keeping. It looked 60 characters either side of the word "logo", which on the
 * real scene reached back across a full stop into
 *
 *   ... a rounded pill button reading "See how it works" sits low-right.
 *   Blot logo small in the bottom-left corner.
 *
 * picked up the BUTTON's "low-right", and reported the mark as correctly placed. The
 * unit test passed because its fixture was a shortened scene without that clause —
 * an instrument error, not a fix. A scene is a list of placements, one per clause, so
 * the clause is the only honest unit to read a placement from.
 */
const sentencesOf = (text) => text.split(/(?<=\.)\s+/);

/**
 * Which side the scene puts the mark on: "left", "right", or null when it never says.
 *
 * Deliberately reports only what the text actually states. A scene that places no mark
 * is not a defect — plenty of shots sign in other ways — and guessing would invent one.
 */
export function markSideInScene(scene) {
  const text = typeof scene === "string" ? scene : "";
  if (!text) return null;

  for (const sentence of sentencesOf(text)) {
    if (!MARK_WORDS.some((w) => sentence.toLowerCase().includes(w))) continue;
    // ⚠️ RIGHT WINS A TIE INSIDE ONE CLAUSE. "the mark sits right of the divider, not
    // left" is correct placement, and a false positive rewrites a scene that was fine.
    if (RIGHT.test(sentence)) return "right";
    if (LEFT.test(sentence)) return "left";
  }
  return null;
}

/** True when this shot is a split AND its mark is standing on the old way's half. */
export function markOnLosingHalf(scene, register) {
  return isSplitRegister(register) && markSideInScene(scene) === "left";
}

const FLIP = [
  [/\bbottom[\s-]?left\b/gi, "bottom-right"],
  [/\blower[\s-]?left\b/gi, "lower-right"],
  [/\btop[\s-]?left\b/gi, "top-right"],
  [/\bupper[\s-]?left\b/gi, "upper-right"],
  [/\bleft[\s-]?hand corner\b/gi, "right-hand corner"],
  [/\bleft corner\b/gi, "right corner"],
];

/**
 * Move the mark across, without touching anything else the scene says.
 *
 * ⚠️ ONLY THE CLAUSE THE MARK IS IN. A blanket left→right on the whole scene would
 * swap the two panels' contents and their headings with it, turning a correct ad
 * inside out to fix a logo. So the rewrite is scoped to the sentence naming the mark.
 */
export function moveMarkToProductHalf(scene) {
  const text = typeof scene === "string" ? scene : "";
  if (!text) return text;

  // Same splitter the reader uses, so what gets corrected is what got detected.
  return sentencesOf(text)
    .map((s) => {
      const has = MARK_WORDS.some((w) => s.toLowerCase().includes(w));
      if (!has || !LEFT.test(s)) return s;
      return FLIP.reduce((acc, [re, to]) => acc.replace(re, to), s);
    })
    .join(" ")
    .trim();
}
