/**
 * The call-to-action button a campaign's objective defaults to. Pure.
 *
 * One definition for push (an ad with no CTA of its own) and for a creative v2 box, whose copy
 * is drafted at the concept step with no copy pass to pick one. ⚠️ A box is only "complete"
 * with a CTA (cohortDraftShape REQUIRED_FOR_COMPLETE), so a v2 box without this never settles
 * and every generation pass redraws it (harness build 2026-09-30: 2 ads drawn 12 times each).
 */
export function objectiveCta(objective) {
  if (objective === "SALES") return "SHOP_NOW";
  if (objective === "LEADS") return "SIGN_UP";
  return "LEARN_MORE";
}
