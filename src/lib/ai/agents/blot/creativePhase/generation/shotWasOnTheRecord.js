/**
 * Has this shot been said out loud, before now?
 *
 * ⚠️ WHY A FIELD BEING FILLED IS NOT CONSENT. Requiring a redraw to carry a
 * direction was supposed to mean nobody gets billed for a picture nobody
 * described. It meant nothing on its own: asked for a direction, the model wrote
 * one. Dogfooded 2026-08-17, "just leave the shot to you" produced a generated ad
 * and this sentence, in the same turn that spent the credits:
 *
 *   "New shot for Ad 2. A lush editorial floral arrangement, overflowing blooms
 *    in soft pinks and creamy whites set against a dreamy event tablescape..."
 *
 * Beautifully described, and described AFTER it was paid for. A required field
 * the model can fill from its own imagination is a formality, not a gate.
 *
 * So the test is not "is there a direction" but "was this direction in the
 * conversation before this turn". Both roles count, and that is the point:
 *   - the owner described the shot  → their words are in history → it runs
 *   - Blot proposed it last turn and they agreed → its words are in history → it runs
 *   - Blot invents it in the same breath as spending → nothing in history → it stops
 *
 * A turn boundary is the cheapest available proof that a human saw the words. It
 * costs one message on the path where a surprise costs money.
 *
 * ⚠️ IT FAILS OPEN WITH NO HISTORY, like ownerQuote and for the same reason: a
 * check that cannot run must not refuse every legitimate redraw. On a real turn
 * there is always history.
 *
 * Pure — no IO.
 */

// Words too common to make two phrases say the same thing.
const NOISE = new Set([
  "the", "a", "an", "and", "or", "if", "your", "you", "we", "our", "is", "are", "for",
  "to", "of", "on", "in", "it", "that", "this", "with", "get", "back", "them", "their",
  "dont", "doesnt", "wont", "not", "no", "yes", "all", "any", "so", "but", "then",
]);

/** Distinctive words, lowercased and depunctuated. */
export function distinctiveWords(text) {
  return [
    ...new Set(
      String(text || "")
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length > 2 && !NOISE.has(w)),
    ),
  ];
}

/**
 * Share of the shot's distinctive words that must already appear. Deliberately
 * well under half: Blot restating the owner in its own words ("brighter" →
 * "bright morning light") is legitimate and must pass, while a scene invented
 * whole shares almost nothing with what came before.
 */
const DEFAULT_THRESHOLD = 0.4;

/**
 * @param {string} direction — the shot about to be drawn
 * @param {Array<{role?: string, content?: string}>} history — the conversation so far
 * @param {number} [threshold]
 * @returns {boolean}
 */
export function shotWasOnTheRecord(direction, history, threshold = DEFAULT_THRESHOLD) {
  const words = distinctiveWords(direction);
  if (words.length === 0) return false;

  const said = new Set(
    distinctiveWords(
      (history || [])
        .map((m) => (typeof m?.content === "string" ? m.content : ""))
        .join("  "),
    ),
  );
  // Nothing to check against. Fail open — see the header.
  if (said.size === 0) return true;

  const shared = words.filter((w) => said.has(w)).length;
  return shared / words.length >= threshold;
}
