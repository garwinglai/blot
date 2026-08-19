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
 * Does `line` carry `agreed` inside it, ignoring case, punctuation and spacing?
 *
 * Deliberately containment and not similarity. A fuzzy match needs a threshold, and a
 * threshold is a knob nobody can set correctly — it would wave through a close
 * paraphrase, which is exactly the swap being caught.
 */
function alsoSays(line, agreed) {
  const flat = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const needle = flat(agreed);
  return Boolean(needle) && flat(line).includes(needle);
}

/**
 * Decide this ad's picture words.
 *
 * ## Three sources, in the order they were agreed
 *
 * ⚠️ AND THE MIDDLE ONE WAS MISSING. Live 2026-08-19 Blot put three headlines to the
 * owner in the angles beat, the owner agreed, and propose_ad_scenes then ran for the
 * first time 41 seconds later and wrote its own. Only ONE line survived the trip —
 * ad 2's, because the owner had typed it themselves. Blot's own agreed line had
 * nothing carrying it, so the owner approved "Run your ads through Blot for 3 months.
 * If you don't earn back your subscription fee, we refund it." and got "Don't earn
 * back your sub fee? We refund it."
 *
 * `hook` is that line: the schema calls it "the approved opening line this ad's copy
 * leads with", it is agreed in the angles beat, and it was already being passed here.
 * It just was not being read. A line the owner has agreed to outranks one written
 * after they agreed, whoever wrote it.
 *
 * @param {Object} args
 * @param {string|null} args.ownerWords — what the model says the owner wrote
 * @param {string|null} args.agreedHook — the line already put to the owner and agreed
 * @param {string|null} args.blotWords  — on_image_text, the model's own line
 * @param {string} args.ownerSaid       — everything the owner typed (ownerWords())
 * @param {boolean} [args.keepsLong]    — the owner was asked and said keep it
 * @returns {{words: string|null, source: "owner"|"agreed"|"blot", problem: string|null, overLength: boolean}}
 */
export function resolvePictureWords({
  ownerWords, agreedHook = null, blotWords, ownerSaid, keepsLong = false,
}) {
  const theirs = typeof ownerWords === "string" ? ownerWords.trim() : "";
  const agreed = typeof agreedHook === "string" ? agreedHook.trim() : "";
  const mine = typeof blotWords === "string" ? blotWords.trim() : "";

  if (!theirs) {
    // Blot's own line, measured against the one the owner already read. Saying MORE
    // is fine — "Machine washable. Just toss it in." is the hook plus the angle, and
    // that is a picture agreeing with its copy. Saying it DIFFERENTLY is the defect.
    if (agreed && !alsoSays(mine, agreed)) {
      // Same length treatment as the owner's own words: a line they agreed to being
      // quietly compressed is what is being fixed here, so it gets asked about too.
      if (agreed.length > MAX_PICTURE_WORDS && !keepsLong) {
        return { words: null, source: "agreed", problem: "too_long", overLength: false };
      }
      return {
        words: agreed,
        source: "agreed",
        problem: null,
        overLength: agreed.length > MAX_PICTURE_WORDS,
      };
    }
    return { words: mine || null, source: "blot", problem: null, overLength: false };
  }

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
