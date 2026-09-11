/**
 * The landing-page kill switch.
 *
 * ⚠️ THE FEATURE IS NOT FINISHED AND NOBODY SHOULD REACH IT YET. Owner's call
 * 2026-09-10: take it out of the two places a person can walk into it — the
 * pre-signup /start read and the Landing page row in the rail — and bring it
 * back when it is ready.
 *
 * ⚠️ NOTHING IS DELETED. `auditLandingPage`, the `landing_page_audits` table,
 * the panel, the routes, `pageAuditStore` and every test stay exactly where they
 * are. This decides only whether a person is SHOWN the feature as a destination
 * of its own.
 *
 * ⚠️ THE CAMPAIGN BUILD AND THE ANALYST STILL READ PAGES, DELIBERATELY. A
 * campaign's page read is part of judging that campaign, not a destination — see
 * project_page_analysis_in_campaign_build. `resolvePageAudit`, the Report tab's
 * landing rows and the chat's `inspect_website` are untouched by this. Only the
 * standalone entry points are gated.
 *
 * ⚠️ IT HAS TO BE ONE SWITCH, NOT A REMOVED ROW. There are five independent ways
 * in: the rail row, the /start checklist track, the /start "Page analysis" tab,
 * the /start analyze stream that MEASURES a page before anyone has signed up,
 * and the two welcome-tutorial steps that send a new owner to open the panel.
 * Hiding the row alone leaves a walkthrough instructing people to click it.
 *
 * ⚠️ IT IS NEXT_PUBLIC BECAUSE MOST OF THOSE GATES ARE CLIENT COMPONENTS. The
 * rail, the lead panel tabs and the checklist all render in the browser. A
 * server-only variable would leave them drawing a row whose data never arrives.
 *
 * Set NEXT_PUBLIC_LANDING_PAGE_ENABLED=true to bring the whole thing back at
 * once. Absent or anything else means off, so production hides it without an env
 * change and a developer opts in deliberately. Same shape, and for the same
 * reasons, as competitorResearchEnabled.js.
 */
export const LANDING_PAGE_ENABLED =
  process.env.NEXT_PUBLIC_LANDING_PAGE_ENABLED === "true";

/**
 * What an API route says when a standalone read is asked for while it is off.
 *
 * A plain 404 would read as a bug to anyone holding a stale tab. This says the
 * feature is off without implying the caller did something wrong.
 */
export const LANDING_PAGE_OFF_MESSAGE =
  "Landing page analysis is turned off right now.";
