/**
 * Did the owner say something about how the picture should LOOK after it was
 * drafted, and does the draft still not reflect it?
 *
 * ⚠️ THE FAILURE THIS EXISTS FOR, live 2026-08-18. The owner wrote "for ad 2 and
 * 3, i want lighter colors for the background." Blot replied with a specific
 * promise — "soft blush or off-white" for one, "light lavender or cream" for the
 * other — and then, 22 seconds later, called confirm_ad_scenes on the shots it
 * already had. Both still read "deep muted violet (#795DA5)" verbatim, and both
 * rendered violet. propose_ad_scenes was never called again.
 *
 * The prompt already warns that a shot you NARRATE does not exist. This is the
 * same failure pointed the other way: a CHANGE was narrated and never made, and
 * the approval gate happily stamped the unchanged shots because nothing compared
 * them against what the owner had just said.
 *
 * ## Why words and not a model call
 *
 * The gate runs on the approval path, where an extra LLM round-trip costs a
 * visible pause on every single confirm. A short vocabulary of look-words is
 * enough: the owner has to name something about the picture for this to fire,
 * and a scene that already contains their word is left alone.
 *
 * ⚠️ IT FAILS OPEN, like ownerQuote and shotWasOnTheRecord. No history, no
 * timestamps, nothing recognisable as direction — the confirm proceeds. A check
 * that cannot run must not block every legitimate approval.
 */

import { distinctiveWords } from "@/lib/ads/plan/offerMatchesAngle";

/**
 * ⚠️ TWO CLASSES, AND ONLY ONE OF THEM IS A CHANGE. An early version treated every
 * picture-word alike, so "use a cream background" flagged a scene reading "a light
 * cream field" — the owner's cream was already answered, and only the pointer word
 * "background" was missing. Naming the thing is not asking for anything.
 *
 * SUBJECT words say WHAT is under discussion. QUALIFIER words say what it should
 * BECOME, and those are the ones a stale scene has failed to answer.
 */
const SUBJECT_WORDS = new Set([
  "background", "backdrop", "colour", "color", "colours", "colors", "palette",
  "photo", "photograph", "image", "picture", "shot", "scene", "visual", "layout",
  "logo", "font", "type", "typeface", "headline", "text", "crop", "framing",
  "product", "screenshot", "interface", "dashboard", "person", "phone", "desk",
]);

/**
 * The words that ask for something different. A scene missing one of these has
 * not been re-drafted since the owner asked.
 */
const QUALIFIER_WORDS = new Set([
  "lighter", "darker", "brighter", "dimmer", "light", "dark", "bright", "muted",
  "white", "black", "cream", "beige", "blush", "pastel", "neon", "gradient",
  "violet", "purple", "coral", "salmon", "peach", "blue", "green", "red",
  "yellow", "orange", "pink", "grey", "gray", "minimal", "busy", "clean", "bold",
  "softer", "warmer", "cooler", "vertical", "horizontal", "bigger", "smaller",
  "closer", "wider", "tighter", "simpler",
]);

/**
 * The look-words an owner used after `since` that the scene does not answer.
 *
 * @param {Object} args
 * @param {string} args.scene — the drafted shot text
 * @param {string|null} args.since — ISO timestamp the scene was drafted at
 * @param {Array<{role?: string, content?: string, created_at?: string}>} args.history
 * @returns {string[]} unanswered look-words, empty when the draft is current
 */
export function unansweredDirection({ scene, since, history }) {
  if (!since || typeof scene !== "string" || !scene.trim()) return [];
  const cutoff = Date.parse(since);
  if (Number.isNaN(cutoff)) return [];

  // Only the OWNER's words count. Blot promising a change is precisely what
  // happened here and precisely what must not stand in for making it.
  const saidAfter = (history || []).filter((m) => {
    if (m?.role !== "user" || typeof m?.content !== "string") return false;
    const at = Date.parse(m?.created_at || "");
    return !Number.isNaN(at) && at > cutoff;
  });
  if (saidAfter.length === 0) return [];

  const sceneWords = new Set(distinctiveWords(scene));
  const spoken = distinctiveWords(saidAfter.map((m) => m.content).join("  "));
  // A qualifier alone is not direction either — "make it bigger" about the ad set
  // is not about the picture. It counts once the owner has also named something in
  // the frame, which is what SUBJECT_WORDS is for.
  if (!spoken.some((w) => SUBJECT_WORDS.has(w))) return [];
  return spoken.filter((w) => QUALIFIER_WORDS.has(w) && !sceneWords.has(w));
}

/**
 * Which of these drafted scenes the owner has since given direction on.
 *
 * @param {Array<{ad_index:number, scene:string, drafted_at:string|null}>} scenes
 * @param {Array} history
 * @returns {Array<{ad_index:number, unanswered:string[]}>}
 */
export function scenesWithUnansweredDirection(scenes, history) {
  return (scenes || [])
    // ⚠️ AN EXACT REPLICATION HAS NO PALETTE OF ITS OWN TO CHANGE. It reproduces an
    // image the owner handed over, so "lighter backgrounds on 2 and 3" is not an
    // instruction to re-draft the copy, and re-drafting it would disturb the one
    // shot they were most specific about.
    .filter((s) => !s?.reference_asset_id)
    .map((s) => ({
      ad_index: s?.ad_index,
      unanswered: unansweredDirection({ scene: s?.scene, since: s?.drafted_at, history }),
    }))
    .filter((s) => s.unanswered.length > 0);
}
