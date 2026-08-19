/**
 * Whether Meta may move this ad's copy BETWEEN slots.
 *
 * Meta calls it "Optimize text per person" (`creative_features_spec.
 * text_optimizations`) and Ads Manager describes it plainly:
 *
 *   "allow text to swap between fields, such as showing your headline as
 *    primary text"
 *
 * ## ⚠️ IT IS NOT THE WORDING ROTATION, AND IT WAS BRIEFLY SHIPPED AS IF IT WERE
 *
 * Rotating the several wordings Blot writes for one ad is what `asset_feed_spec`
 * does on its own — see services/meta/ads/textRotation.js. This feature sits on
 * top of that and does a different thing: it takes a line written for one slot
 * and shows it in another.
 *
 * That matters because Blot does not write interchangeable copy. A headline is a
 * ~40-character scroll-stopper. A primary text is a hook, a payoff, a proof and
 * an ask, and it runs to 150+ characters. Promote the second into the first's
 * place and Meta cuts it off mid-sentence; promote the first into the second's
 * place and the ad's whole argument is one short line.
 *
 * ## So the decision is the copy's shape, not a preference
 *
 * ⚠️ THE HEADLINE SLOT IS THE SHORT ONE. It is the only direction that can
 * actually break: a headline reads fine as primary text (it is merely brief),
 * but a primary text over `HEADLINE_SLOT_CHARS` in the headline slot is
 * truncated. So the gate is one question — would every line still read where
 * Meta might put it?
 *
 * Almost always the answer is no, and this is off. That is the correct default
 * and not a hardcoded one: an ad whose lines are all short turns it on by
 * itself, and the reason is always sayable in plain English.
 *
 * The plan may override in either direction — see `resolveTextPlacement`.
 *
 * Pure. No network, no plan reads.
 */

/**
 * The headline slot's usable length before Meta truncates.
 *
 * Meta's own creative guidance puts headlines at 40 characters; feed placements
 * cut earlier on narrow screens. Used as the ceiling a primary text must clear
 * to survive being shown as a headline.
 */
export const HEADLINE_SLOT_CHARS = 40;

const lengths = (list) =>
  (Array.isArray(list) ? list : [list])
    .map((t) => (typeof t === "string" ? t.trim() : ""))
    .filter(Boolean)
    .map((t) => t.length);

/**
 * Blot's call, from the ad's own copy.
 *
 * @param {{ messages?: string[], headlines?: string[] }} copy
 * @returns {{ enrol: boolean, reason: string }} `reason` is user-facing prose.
 */
export function decideTextPlacement({ messages, headlines } = {}) {
  const bodyLens = lengths(messages);
  const titleLens = lengths(headlines);
  if (bodyLens.length === 0 || titleLens.length === 0) {
    return { enrol: false, reason: "This ad is missing a line, so nothing can be moved safely." };
  }
  const longestBody = Math.max(...bodyLens);
  if (longestBody > HEADLINE_SLOT_CHARS) {
    return {
      enrol: false,
      reason: `Your primary text runs to ${longestBody} characters. Meta cuts the headline slot off around `
        + `${HEADLINE_SLOT_CHARS}, so the words stay where they were written.`,
    };
  }
  return {
    enrol: true,
    reason: `Every line here fits the headline slot, so Meta can place them either way without cutting one off.`,
  };
}

/**
 * The plan's setting applied to one ad's copy.
 *
 * `setting` is deliberately tri-state. `null`/`undefined` is not "off" — it is
 * "Blot's call", which is what the plan carries unless the owner has said
 * otherwise, and it is decided per ad because each ad has its own copy.
 *
 * @param {{ setting?: boolean|null, messages?: string[], headlines?: string[] }} p
 * @returns {{ enrol: boolean, reason: string, decidedBy: "user"|"blot" }}
 */
export function resolveTextPlacement({ setting, messages, headlines } = {}) {
  if (setting === true) {
    return { enrol: true, reason: "You turned this on for every ad.", decidedBy: "user" };
  }
  if (setting === false) {
    return { enrol: false, reason: "You turned this off for every ad.", decidedBy: "user" };
  }
  return { ...decideTextPlacement({ messages, headlines }), decidedBy: "blot" };
}
