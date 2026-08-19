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
 * It was not a length problem. Nothing had ever asked whether the owner already
 * wrote the line, so the art-direction step wrote its own and no check noticed the
 * difference.
 *
 * ## There is no length limit, and there was never a reason for one
 *
 * A 60-character cap used to live here, mirrored as a zod max on on_image_text. It
 * was ours, not Meta's — Meta retired its 20% text rule in 2021 and has never read
 * the letters inside an image at all. The number was a guess at where image models
 * start garbling type, it was never measured, and its cost was paid on every ad:
 * the headline got worse so a rule nobody had validated could hold. A headline
 * should be the best one for the ad. Length is a craft decision the art direction
 * makes, not a boundary this file enforces.
 *
 * What survives is the part that was actually load-bearing: an owner's line must be
 * one they typed, and a line already put to them is binding. Neither needs a cap.
 *
 * Pure — no IO.
 */

import { normalizeSaid } from "@/lib/ai/agents/blot/simple/ownerQuote";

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
 *
 * Exported because three places now need the same question answered — the picture
 * words here, the copy variants, and the build-time re-check — and three private
 * copies of one rule is three places a fix can miss.
 */
export function carriesLine(line, agreed) {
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
 * @returns {{words: string|null, source: "owner"|"agreed"|"blot", problem: string|null}}
 */
export function resolvePictureWords({ ownerWords, agreedHook = null, blotWords, ownerSaid }) {
  const theirs = typeof ownerWords === "string" ? ownerWords.trim() : "";
  const agreed = typeof agreedHook === "string" ? agreedHook.trim() : "";
  const mine = typeof blotWords === "string" ? blotWords.trim() : "";

  if (!theirs) {
    // Blot's own line, measured against the one the owner already read. Saying MORE
    // is fine — "Machine washable. Just toss it in." is the hook plus the angle, and
    // that is a picture agreeing with its copy. Saying it DIFFERENTLY is the defect.
    if (agreed && !carriesLine(mine, agreed)) {
      return { words: agreed, source: "agreed", problem: null };
    }
    return { words: mine || null, source: "blot", problem: null };
  }

  if (!ownerTypedWords(ownerSaid, theirs)) {
    return { words: null, source: "owner", problem: "not_said" };
  }
  // Theirs, exactly as written, however long they wrote it.
  return { words: theirs, source: "owner", problem: null };
}
