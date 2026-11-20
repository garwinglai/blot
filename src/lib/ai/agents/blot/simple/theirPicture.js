/**
 * The picture an owner described for an angle, kept only when it is theirs. Pure.
 *
 * ⚠️ A PICTURE CARRIED AS THEIRS IS DRAWN AS THEIRS (owner call 2026-11-20). Campaign 5acaa445: the
 * owner described three ads; the chat recorded each with its own paraphrase as the picture, and for
 * the one where they described no picture at all it wrote "a busy store owner handling orders",
 * which became a man taping boxes. A picture kept here is written by the described-ad writer
 * (writeDescribedAd), which makes exactly what it says, so it has to be the owner's words.
 *
 * Loose per word, strict over the whole: a model copying free text fixes typos and plurals
 * ("notfication", "button"), so each word may be a near miss (sameWord), but most of the
 * description's words must be ones they typed. A paraphrase that brings its own scene fails.
 */
import { sameWord, FILLER, wordsIn } from "@/lib/ads/campaignFlow/intake/verifyIntake";
import { normalizeSaid } from "./ownerQuote";

/** Share of the picture's own words the owner typed, from 0 to 1. Pure. */
export function theirShare(picture, typed) {
  const said = wordsIn(normalizeSaid(typed));
  const words = wordsIn(normalizeSaid(picture)).filter((w) => w.length >= 3 && !FILLER.has(w));
  if (!words.length) return 0;
  return words.filter((w) => said.some((t) => sameWord(t, w))).length / words.length;
}

// Measured on campaign 5acaa445: the chat's copies of real descriptions scored 0.83 and 0.94, its
// invented picture 0.54.
export const THEIRS_AT = 0.7;

/**
 * The picture when it is theirs, else null. With nothing they typed to check against, it fails
 * closed: Blot's normal writer then picks the picture, which is what an unchecked note would be.
 */
export function theirPicture(picture, typed) {
  const p = String(picture || "").trim();
  if (!p || !String(typed || "").trim()) return null;
  return theirShare(p, typed) >= THEIRS_AT ? p : null;
}
