/**
 * Whether Meta may move this ad's copy BETWEEN slots.
 *
 * Meta calls it "Optimize text per person" (`creative_features_spec.
 * text_optimizations`) and Ads Manager describes it plainly:
 *
 *   "allow text to swap between fields, such as showing your headline as
 *    primary text"
 *
 * ## ⚠️ IT MOVES TEXT IN EVERY DIRECTION, NOT JUST THE SAFE ONE
 *
 * Ads Manager's example is the harmless direction — a headline shown as primary
 * text, short copy landing in a long slot. Meta's own help centre is explicit
 * that it goes both ways: primary text can be moved to the headline or the
 * description, the description to the primary text or the headline, and the
 * headline to either of the others. The gate below depends on that, so it is
 * sourced rather than inferred:
 * https://www.facebook.com/business/help/673914082460621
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
 * ## Three voices, in order — see `resolveTextPlacement`
 *
 * The length check is the FLOOR, not the whole decision. Whether flexible
 * placement is a good idea for THIS campaign is a judgement about the business:
 * a regulated vertical where a cut-off claim is a compliance problem, an owner
 * who wrote the words themselves, a brand whose headline is a wordmark that
 * reads as nonsense in the body. Blot makes that call at plan time and says why.
 *
 *   1. THE OWNER wins outright. They can see the warning and overrule it.
 *   2. BLOT decides per campaign, with a stated reason — but ⚠️ it may only turn
 *      this ON where the copy can survive it. A truncated headline is a defect,
 *      not a strategy, so the length gate vetoes Blot and never the owner.
 *   3. NOBODY SAID → the copy's own shape decides.
 *
 * Pure. No network, no plan reads.
 */

/**
 * The headline slot's usable length before Meta truncates.
 *
 * Meta's creative guidance puts headlines at about 40 characters and recommends
 * fewer; feed placements cut earlier on narrow screens, so this is a ceiling and
 * not a cliff. Used as the length a primary text must come under to survive
 * being shown as a headline. Say "about 40" in anything a user reads — there is
 * no single number to promise.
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
    return { enrol: false, reason: "Off. This ad is missing a line, so nothing can be moved safely." };
  }
  const longestBody = Math.max(...bodyLens);
  if (longestBody > HEADLINE_SLOT_CHARS) {
    return {
      enrol: false,
      reason: `Off. Your primary text runs to ${longestBody} characters, and Meta could move it into the `
        + `headline slot, which shows about ${HEADLINE_SLOT_CHARS} before it cuts off.`,
    };
  }
  return {
    enrol: true,
    reason: "On. Every line on this ad is short enough for the headline slot, so Meta can move them "
      + "around without cutting one off.",
  };
}

/**
 * The plan's Text placement decision applied to one ad's copy.
 *
 * `placement` is `plan_data.creative_settings.text_placement`, or the same shape
 * on ONE ad (`creatives[i].text_placement`), which outranks it:
 * `{ setting: true|false|null, decided_by: "user"|"blot", scope: "ad"|"campaign", reason }`.
 *
 * ⚠️ `setting: null` IS NOT `false`. It means nobody has ruled, which is what a
 * plan carries by default, and the copy decides — per ad, because each ad has
 * its own lines. Collapsing "no opinion" into "off" would freeze the default and
 * the ads whose copy is short enough would never get it.
 *
 * @param {{ placement?: Object|null, messages?: string[], headlines?: string[] }} p
 * @returns {{ enrol: boolean, reason: string, decidedBy: "user"|"blot"|"copy" }}
 */
export function resolveTextPlacement({ placement, messages, headlines } = {}) {
  const setting = placement?.setting;
  const said = setting === true || setting === false;
  const stated = typeof placement?.reason === "string" && placement.reason.trim() ? placement.reason.trim() : null;

  // 1. The owner has the last word, in both directions. They saw the warning.
  if (said && placement?.decided_by === "user") {
    // Say WHICH ads they changed. The same record is written from the plan (all
    // of them) and from one ad's own switch, and "every ad" on a single-ad
    // override is the kind of small lie that costs trust in the whole surface.
    const where = placement?.scope === "ad" ? "this ad" : "every ad";
    return {
      enrol: setting,
      reason: stated || (setting ? `You turned this on for ${where}.` : `You turned this off for ${where}.`),
      decidedBy: "user",
    };
  }

  // 2. Blot's call for this campaign. Turning it OFF needs no permission —
  //    keeping words where they were written is always safe. Turning it ON is
  //    checked against the copy, because Blot decided before the copy existed.
  if (said && placement?.decided_by === "blot") {
    if (setting === false) {
      return { enrol: false, reason: stated || "Blot kept every line in the slot it was written for.", decidedBy: "blot" };
    }
    const gate = decideTextPlacement({ messages, headlines });
    if (!gate.enrol) return { ...gate, decidedBy: "copy" };
    return { enrol: true, reason: stated || gate.reason, decidedBy: "blot" };
  }

  // 3. Nobody ruled — the copy's own shape decides.
  return { ...decideTextPlacement({ messages, headlines }), decidedBy: "copy" };
}
