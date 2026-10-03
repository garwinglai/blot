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

const JOB = {
  exact: "Build it exactly like this ad: the same kind of ad, the same layout and look, the same kind of photograph, and the same number and size of word blocks. Swap in this business: its product in the photograph, its own argument in the words.",
  like: "Build it like this ad: keep its structure and its look and feel (where things sit, the type, the colors, the mood, the kind of photograph), and change what is in it, so the picture need not show the same items. It reads as this business's own ad in that style.",
};

const OWN = "Its words, numbers, claims, names and logo belong to someone else and never appear. Every word is this business's own, true to what it offers.";
// ⚠️ SIZES IN WORDS (reference trial 2026-10-03): "the headline takes the top ~45%" and "a set of
// three cards" in the picture were read as claims the ad makes, and sent back as invented numbers.
const IN_WORDS = "Say sizes and positions in words (the top half, most of the frame, a few stacked cards), never in numbers: every number in the picture is read as something the ad says.";

/** The block the writer reads, or null with no reference. */
export function referenceBlock(reference) {
  if (!reference?.mode) return null;
  const r = reference.read;
  const facts = r
    ? [`Kind: ${r.kind}`, `Layout: ${r.layout}`, `Look: ${r.look}`, r.photo ? `Photograph: ${r.photo}` : null, `Shows: ${r.shows}`].filter(Boolean).join("\n")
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
 * For a screenshot the owner gave to show on a phone or screen in the ad.
 * ⚠️ ONE DEVICE (reference trial 2026-10-03): the photo held a dark phone and the layout floated a
 * second device with the screenshot over it. The layout draws the device; the photo is the setting.
 */
export const SCREEN_LINE = "[THE OWNER'S SCREENSHOT] The owner gave a screenshot of their product to show in the ad. The layout draws the one device that holds the real image, so the photograph is only the setting around it (a desk, a room, a surface) with no phone, laptop or screen of its own. Never describe what is on that screen in your own words.";

/** A phone, laptop or other screen named in a description. */
export const DEVICE = /\b(phones?|smartphones?|iphones?|laptops?|screens?|tablets?|ipads?|monitors?|computers?|displays?)\b/i;

// "No screens anywhere" and a "phone snapshot" (how it is shot) name no device in the picture.
const NOT_A_DEVICE = /\bno\b[^.]*|\b(?:smart)?phone[- ](?:snapshot|photo|camera|shot|picture)s?\b/gi;

/** With the owner's screenshot, a photograph that holds a device of its own makes two devices. Pure. */
export function deviceInPhoto(ideas = [], screen = false) {
  if (!screen) return [];
  return ideas.flatMap((idea, i) => {
    const device = String(idea?.photo || "").replace(NOT_A_DEVICE, "").match(DEVICE);
    return device
      ? [`Idea ${i + 1}'s photograph holds a ${device[1].toLowerCase()}. The layout draws the one device with the owner's screenshot, so the photograph is only the setting around it: describe it with no phone, laptop or screen.`]
      : [];
  });
}
