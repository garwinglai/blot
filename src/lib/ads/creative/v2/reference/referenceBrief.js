/**
 * How an ad the owner gave shapes the one they get (owner call 2026-10-03, migration item 4):
 *  - "exact": the same layout and look, with their words and product swapped in.
 *  - "like": the same structure and look and feel, changed up, so the picture need not show the
 *    same items.
 * Either way the reference's words, numbers, claims and brand belong to someone else and never
 * appear: every word is this business's, held to its facts by the usual checks. Pure.
 */
import { saysTheSame } from "../repeatsAnAd";

export const REFERENCE_MODES = ["exact", "like"];

// ⚠️ ITS LOOK, NEVER ITS SCENE (dogfood 2026-11-19). Told to keep "the same kind of photograph" with no
// product photo to swap in, the writer described the reference's own man, mug and garden for a kitchen
// remodeler, and the image model drew them. The shot is copied; what it shows is this business's.
const JOB = {
  exact: "Build it exactly like this ad: the same kind of ad, the same layout and look, the same kind of shot (its framing, angle and light), and the same number and size of word blocks. Swap in this business: what the picture shows is its own product, its work or the result its buyer gets, and the words are its own argument.",
  like: "Build it like this ad: keep its structure and its look and feel (where things sit, the type, the colors, the mood, the kind of shot), and change what is in it: the picture shows this business's own product, work or result. It reads as this business's own ad in that style.",
};

const OWN = "Its people, place and objects, its words, numbers, claims, names and logo belong to someone else and never appear. Every word is this business's own, true to what it offers.";
// ⚠️ SIZES IN WORDS (reference trial 2026-10-03): "the headline takes the top ~45%" and "a set of
// three cards" in the picture were read as claims the ad makes, and sent back as invented numbers.
const IN_WORDS = "Say sizes and positions in words (the top half, most of the frame, a few stacked cards), never in numbers: every number in the picture is read as something the ad says.";

/** The block the writer reads, or null with no reference. */
export function referenceBlock(reference) {
  if (!reference?.mode) return null;
  const r = reference.read;
  const facts = r
    ? [`Kind: ${r.kind}`, `Layout: ${r.layout}`, `Look: ${r.look}`, r.photo ? `How its photograph is shot: ${r.photo}` : null].filter(Boolean).join("\n")
    : "The drawing step sees it; build the idea for its structure.";
  return `[THE AD TO FOLLOW] The owner gave an ad to build from.\n${facts}\n${JOB[reference.mode] || JOB.like} ${OWN} ${IN_WORDS}`;
}

/** Ideas that set the reference's own words. Pure. */
export function copiesReference(ideas = [], read = null) {
  const theirs = (read?.words || []).filter((w) => String(w).trim().split(/\s+/).length >= 2);
  if (!theirs.length) return [];
  return ideas.flatMap((idea, i) => {
    const lines = [idea?.on_image_words, idea?.headline].filter(Boolean);
    const copied = theirs.find((w) => lines.some((l) => saysTheSame(l, w)));
    return copied ? [`Idea ${i + 1} sets the reference ad's own words ("${copied}"). They belong to another business: write this business's own.`] : [];
  });
}

/**
 * For a screenshot the owner gave to show in the ad. The image model receives it and is told to show
 * it exactly as it is (drawAd's reference images), so the writer places it and never retells it.
 */
export const SCREEN_LINE = "[THE OWNER'S SCREENSHOT] The owner gave a screenshot of their product to show in the ad. The image model receives it, so place it in the prompt as the one screen in the ad, on a phone, a laptop or a card that fits its shape, shown exactly as it is. Never describe what is on that screen in your own words.";

/** A phone, laptop or other screen named in a description. */
export const DEVICE = /\b(phones?|smartphones?|iphones?|laptops?|screens?|tablets?|ipads?|monitors?|computers?|displays?)\b/i;
