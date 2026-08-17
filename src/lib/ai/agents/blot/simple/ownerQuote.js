/**
 * Did the owner actually say this?
 *
 * ⚠️ WHY EVIDENCE AND NOT ASSERTION. Blot is allowed to override several defaults
 * that protect the owner's own work — not copying an image they shared, or
 * regenerating a finished ad instead of running it. Every one of those overrides
 * used to be free: the model stated a reason and the reason was accepted.
 *
 * A guard with a free opt-out is one the model learns to route around rather than
 * fix, and this repo has watched it happen twice. Dogfooded 2026-08-14, the model
 * excused an unclaimed reference by telling the owner "that screenshot doesn't
 * have a saved asset ID in your library" — false, the id was printed in the very
 * refusal it had just read, and the owner had never said anything like it.
 *
 * So a reason is only evidence if it can be checked against what the owner really
 * typed. Paraphrase fails. Invention fails. The model's own reasoning fails. Only
 * their words count.
 *
 * ⚠️ IT FAILS OPEN WITH NO HISTORY, deliberately. A check that cannot run must not
 * refuse every legitimate override — that turns a safeguard into an outage. On a
 * real turn there is always history.
 */

/** Punctuation- and case-insensitive, so quoting style never decides a gate. */
export function normalizeSaid(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Everything the OWNER typed this conversation, normalized into one haystack.
 * Assistant turns are excluded on purpose: the model quoting itself is exactly
 * the failure this exists to catch.
 */
export function ownerWords(history) {
  return normalizeSaid(
    (history || [])
      .filter((m) => m?.role === "user")
      .map((m) => (typeof m?.content === "string" ? m.content : ""))
      .join("  "),
  );
}

/**
 * True when `quote` is really something the owner typed.
 *
 * ⚠️ THE 8-CHARACTER FLOOR IS LOAD-BEARING. Without it "ok" or "no" matches half
 * of any conversation by accident, and the gate is decorative.
 *
 * @param {string} said   — output of ownerWords(history)
 * @param {string} quote  — the words the model attributes to the owner
 */
export function ownerReallySaid(said, quote) {
  const q = normalizeSaid(quote);
  if (!q) return false;
  if (!said) return true; // no history to check against — fail open, see header
  return q.length >= 8 && said.includes(q);
}
