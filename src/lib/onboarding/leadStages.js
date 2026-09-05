/**
 * The pre-signup stage ordering, in one place.
 *
 * `onboarding_leads.stage` is TEXT rather than an enum precisely so a stage can
 * be added without a migration (see the table's own comment). The cost of that
 * freedom is that nothing in Postgres knows what the legal values are, or which
 * of them is further along than which — so this file is the only thing that
 * does. The flow writes these, and the admin funnel reports against them.
 *
 * This is the pre-signup half of the same journey lib/onboarding/steps.js owns
 * the post-signup half of. Together they are the whole path from "landed on
 * /start" to "finished onboarding", which is why both are read by
 * lib/admin/gatherLeads.js rather than either being restated there.
 *
 * ⚠️ ORDER IS MEANING HERE, NOT PRESENTATION. furthestStage compares by index,
 * so putting a stage in the wrong slot silently reports people as having got
 * further (or less far) than they did. Append new stages at the point in the
 * journey they actually happen.
 */

/**
 * ⚠️ `arrived` IS A ROW WITH NO EMAIL AND NO WEBSITE, AND THAT IS THE POINT.
 * It is written when somebody loads /start, before they have typed anything, so
 * the funnel can show how many people saw the form and walked away from it.
 * Every other stage implies the form was submitted.
 *
 * Anything that counts leads must decide explicitly whether these rows are in
 * scope — see countRecentLeads in leadStore.js, where counting them would have
 * spent a visitor's rate limit on page refreshes.
 */
export const ARRIVED = "arrived";

export const LEAD_STAGES = [
  ARRIVED,
  "identify",
  "confirm_site",
  "analyzing",
  "done",
  "signup",
];

/** Plain language, for anywhere a stage is reported rather than branched on. */
export const LEAD_STAGE_LABELS = {
  [ARRIVED]: "Opened /start, typed nothing",
  identify: "Gave email and website",
  confirm_site: "Asked to confirm the site",
  analyzing: "Watched Blot work",
  done: "Saw the report",
  signup: "Opened the signup form",
};

/**
 * How far along a stage is. Unknown stages sort to the front rather than
 * throwing: a row written by a newer deploy than the one reading it should
 * report as "early", never crash the admin page.
 */
export function stageIndex(stage) {
  const i = LEAD_STAGES.indexOf(stage);
  return i === -1 ? 0 : i;
}

/**
 * The furthest of two stages.
 *
 * ⚠️ THE ROW'S `stage` CAN GO BACKWARDS AND THE FUNNEL MUST NOT. Correcting a
 * typo'd website resets the stage to `identify` (see lead/route.js), so someone
 * who reached `done`, fixed their URL and left is sitting on `identify` with a
 * finished analysis on the row. Reporting that as "never got past the email" is
 * wrong, and it is wrong about the exact person most worth chasing.
 */
export function furthestStage(a, b) {
  return stageIndex(a) >= stageIndex(b) ? a : b;
}
