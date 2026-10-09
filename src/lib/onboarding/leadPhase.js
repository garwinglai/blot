/**
 * Which screen /start shows for a lead row.
 *
 * ⚠️ An allow-list, not a fallback: listing the stages that come after
 * confirmation makes the guarantee structural, since there is no route into
 * the conversation that skips the visitor saying yes, this is my website. A
 * stage this does not recognise resolves to the confirmation card, the safe
 * screen. Asking twice costs a click; starting a paid analysis of a site
 * nobody confirmed costs money and trust.
 *
 * ⚠️ AN IDENTITY IS NOT A SUBMITTED FORM. /prefetch reads the site while the
 * visitor is still typing their email and writes `identity` onto the row
 * before step 1 is ever submitted. Keying on identity alone showed the confirm
 * card for a row with no website and no email, and confirming it started an
 * analysis the route can only refuse ("No website on this session"), which left
 * the checklist spinning for good. `websiteUrl` is written only by the submit.
 */
export const CONFIRMED_STAGES = ["analyzing", "done", "signup"];

export function leadPhase(lead) {
  if (!lead?.identity || !lead.websiteUrl) return "start";
  return CONFIRMED_STAGES.includes(lead.stage) ? "working" : "confirm";
}

/**
 * A refused start, as a checklist row. The stream reports its own failures as
 * failed steps, but a request turned away before it streams has no events, and
 * an empty list renders as every step still spinning.
 */
export const FAILED_START_STATUS = "Couldn't start reading your site. Refresh the page to try again.";

export function progressWithFailedStart(analysis) {
  if (analysis?.status !== "error" || analysis.progress?.length) return analysis?.progress;
  return [{ type: "progress", step: "crawl", status: FAILED_START_STATUS, done: true, failed: true }];
}
