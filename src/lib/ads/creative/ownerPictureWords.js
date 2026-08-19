/**
 * Whose words go on the picture.
 *
 * ⚠️ THEIRS, WHEN THEY WROTE THEM. Live 2026-08-19 the brief read "second angle is
 * testing - still losing money on Meta ads? let blot analyze your campaign for
 * free". Blot repeated that back verbatim twice, the owner approved it, and the
 * drafted shot then read "Stop wasting your Meta budget" — a line they never wrote,
 * missing the free analysis that was the whole hook. Their words survived three
 * turns and were replaced at the last one.
 *
 * It was not a length problem. Theirs was 31 characters against a 60-character
 * slot. Nothing had ever asked whether the owner already wrote the line, so the
 * art-direction step wrote its own and no check noticed the difference.
 *
 * ## The limit is a conversation, not a trim
 *
 * A long line still has to be dealt with — words set in an image get harder to
 * render the more of them there are, and a garbled headline makes the ad unusable.
 * But shortening someone's ad copy for them, silently, is the same defect wearing
 * a better excuse. So an over-length line stops and asks, and if the owner says
 * keep it, it is kept exactly as written.
 *
 * Pure — no IO.
 */

import { normalizeSaid } from "@/lib/ai/agents/blot/simple/ownerQuote";

/** Matches on_image_text's cap in proposeAdScenes — one number, two places. */
export const MAX_PICTURE_WORDS = 60;

/**
 * Did the owner type these words?
 *
 * ⚠️ NO LENGTH FLOOR, unlike ownerReallySaid, and the difference is deliberate.
 * That floor exists so a bare "ok" cannot excuse an image; here the question is
 * whether a SPECIFIC proposed string appears in what the owner wrote, and a short
 * true line ("$59/mo", "Free trial") is exactly the kind a headline wants. A floor
 * would dead-end the shortest legitimate lines, which is the opposite of the point.
 */
export function ownerTypedWords(said, words) {
  const w = normalizeSaid(words);
  if (!w) return false;
  const haystack = normalizeSaid(said);
  if (!haystack) return true; // nothing to check against — fail open
  return haystack.includes(w);
}

/**
 * Decide this ad's picture words.
 *
 * @param {Object} args
 * @param {string|null} args.ownerWords — what the model says the owner wrote
 * @param {string|null} args.blotWords  — on_image_text, the model's own line
 * @param {string} args.ownerSaid       — everything the owner typed (ownerWords())
 * @param {boolean} [args.keepsLong]    — the owner was asked and said keep it
 * @returns {{words: string|null, source: "owner"|"blot", problem: string|null, overLength: boolean}}
 */
export function resolvePictureWords({ ownerWords, blotWords, ownerSaid, keepsLong = false }) {
  const theirs = typeof ownerWords === "string" ? ownerWords.trim() : "";
  const mine = typeof blotWords === "string" ? blotWords.trim() : "";

  // The normal case: they briefed an angle and left the line to Blot.
  if (!theirs) return { words: mine || null, source: "blot", problem: null, overLength: false };

  if (!ownerTypedWords(ownerSaid, theirs)) {
    return { words: null, source: "owner", problem: "not_said", overLength: false };
  }
  if (theirs.length > MAX_PICTURE_WORDS && !keepsLong) {
    return { words: null, source: "owner", problem: "too_long", overLength: false };
  }
  // Theirs, exactly as written — including a long one they chose to keep.
  return {
    words: theirs,
    source: "owner",
    problem: null,
    overLength: theirs.length > MAX_PICTURE_WORDS,
  };
}
