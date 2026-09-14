/**
 * On a split before/after ad, whose half is the advertiser's mark standing on?
 *
 * ⚠️ A brief can ask, in prose, for the mark on the product's half and still place
 * it under the "old way" panel instead — the render is not misrendered, so no
 * validity gate catches it, and a human reviewer sees a beautiful picture arguing
 * backwards. This check is mechanical rather than another prose instruction, in
 * the shape the invented-figure chain in artDirectAd already uses: detect in the
 * written scene, re-direct once, and correct deterministically if it survives.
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
 * ⚠️ Sentences, not a character window. A fixed window around the word "logo" can
 * reach across a full stop into an unrelated clause (a button's placement, say) and
 * report the mark as correctly placed when it isn't. A scene is a list of
 * placements, one per clause, so the clause is the only honest unit to read one from.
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
