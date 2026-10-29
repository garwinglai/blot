/**
 * What a live change does on Meta, said once and briefly before the owner continues. Pure.
 *
 * ONE SHORT TEMPLATE PER KIND OF CHANGE, chosen by what is being edited, plus one note for
 * something that has not run yet. Owner call 2026-10-29: an edit confirmation is not the place
 * for a report. An earlier version read the ad's delivery and its ad set's pace from Meta on
 * open and worked out weeks to settle, which was slow and more than a headline fix needs. The
 * specifics belong in Blot's analysis, where the owner is deciding something.
 *
 * Every claim is Meta's own (help center, "Significant edits and learning phase", read
 * 2026-10-29):
 *   - A change to an ad's creative, the targeting, the optimization event or the bid strategy
 *     is a significant edit: the ad set re-enters learning, with "less stable performance and a
 *     higher cost per result". On a campaign budget a bid change can send several ad sets back.
 *   - A budget change "may or may not be significant, depending on the magnitude". Meta's own
 *     example: $100 to $101 is not likely to restart learning, $100 to $1,000 may.
 *     ⚠️ There is NO 20% line in Meta's text. The "about 20%" this product used to print is a
 *     rule of thumb, not Meta's rule.
 *   - An edited published ad goes back through review, and its likes, comments and shares from
 *     before the edit "may not be visible".
 *
 * ⚠️ STATED, NEVER BLOCKED (feedback_no_hard_blocks).
 * ⚠️ UI copy: no em dashes or semicolons.
 */

const LEARNING = "so cost per result is usually higher and less steady for a while";

const TEMPLATES = {
  ad: `Meta saves this as a new version of the same ad. It goes back to review, and the ad set starts learning again, ${LEARNING}. Likes and comments from before may not show.`,
  adset: `The ad set starts learning again, ${LEARNING}.`,
  campaign: `Every ad set in this campaign may start learning again, ${LEARNING}.`,
  budget: "Small changes usually do not matter. Meta's own example: going from $100 to $101 a day is not likely to restart learning, but $100 to $1,000 may.",
};

const NOT_RUN = {
  ad: "If this ad hasn't run yet, none of this applies.",
  adset: "If this ad set hasn't run yet, none of this applies.",
  campaign: "If this campaign hasn't run yet, none of this applies.",
  budget: "If this hasn't run yet, none of this applies.",
};

/**
 * @param {"ad"|"adset"|"campaign"|"budget"} scope — what is being changed
 * @returns {{ text: string, note: string }}
 */
export function liveEditNote(scope = "adset") {
  const key = TEMPLATES[scope] ? scope : "adset";
  return { text: TEMPLATES[key], note: NOT_RUN[key] };
}
