/**
 * Whose words go on the picture.
 *
 * ⚠️ Theirs, when they wrote them. Once an owner's exact line is confirmed, a later
 * art-direction step must not quietly write its own replacement — the picture has
 * to carry the words the owner approved, not a paraphrase.
 *
 * ## No length limit, on purpose
 *
 * Meta does not read the letters inside an image and imposes no length rule. A
 * length cap here would be ours alone, unvalidated, and would degrade the headline
 * to satisfy a boundary nobody measured. Length is a craft decision the art
 * direction makes; this file only checks whose words they are, never how long.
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
 * ⚠️ `hook` is the middle source and must be checked, not just carried. It is "the
 * approved opening line this ad's copy leads with," agreed in the angles beat
 * before propose_ad_scenes runs. A line the owner has already agreed to outranks
 * one written afterward by the art-direction step, whoever wrote the later one.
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
