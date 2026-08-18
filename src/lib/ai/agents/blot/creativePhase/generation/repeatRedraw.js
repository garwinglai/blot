/**
 * Is this redraw the same brief that just produced the picture they're rejecting?
 *
 * ⚠️ THE FAILURE. Dogfooded 2026-08-17. Redraw an ad, get a picture, hit the
 * refresh button on the card: Blot regenerated immediately, spending credits, and
 * returned a near-identical shot. It had inferred the direction from EARLIER in
 * the conversation ("dashboard card on navy, green line, from above") and re-ran
 * it, because the tool's own rule — skip the ask when they already told you — is
 * true of the conversation and false of the moment. A bare redraw AFTER a redraw
 * is not "they already told me". It is "that one is not it".
 *
 * Re-running a brief the owner has just seen and rejected is the single outcome
 * guaranteed to be wrong, and it is the one that costs them money. So the same
 * brief twice on the same ad is refused, and the refusal sends Blot back to the
 * question it should have asked.
 *
 * ⚠️ IT COMPARES THE BRIEF, NOT THE PICTURE. Two runs of one brief land in
 * different places, and someone who says "same idea, try again" is entitled to
 * that — but they have to SAY it, which is a different input and passes. What
 * cannot pass is Blot deciding on their behalf.
 *
 * Pure — no IO.
 */

/** Case, punctuation and spacing carry no intent here. */
function normalize(text) {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * @param {Object|null} last - phase_state.last_redraw
 * @param {Object} next - the redraw being proposed
 * @param {number} next.adIndex
 * @param {string|null} [next.direction]
 * @param {string} [next.overlayMode]
 * @param {string|null} [next.overlayText]
 * @param {string|null} [next.reference] - use_reference, when one was asked for
 * @returns {boolean}
 */
export function isRepeatRedraw(last, next) {
  if (!last || typeof last !== "object") return false;
  if (last.ad_index !== next?.adIndex) return false;

  // Any of these moving means the owner changed something, so it is a new brief
  // even when the scene wording is untouched: "same shot, no text" is a real and
  // different ask.
  if (normalize(last.direction) !== normalize(next?.direction)) return false;
  if ((last.overlay_mode || "keep") !== (next?.overlayMode || "keep")) return false;
  if (normalize(last.overlay_text) !== normalize(next?.overlayText)) return false;
  // A reference arriving (or changing) is the biggest possible change of brief.
  if ((last.reference || null) !== (next?.reference || null)) return false;

  return true;
}

/** What to persist after a redraw runs, so the next one can be compared to it. */
export function redrawFingerprint({ adIndex, direction, overlayMode, overlayText, reference }) {
  return {
    ad_index: adIndex,
    direction: direction || null,
    overlay_mode: overlayMode || "keep",
    overlay_text: overlayText || null,
    reference: reference || null,
  };
}
