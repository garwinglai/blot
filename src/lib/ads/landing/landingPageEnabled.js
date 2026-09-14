/**
 * The landing-page kill switch. The feature (`auditLandingPage`, the
 * `landing_page_audits` table, the panel, its routes, `pageAuditStore`) stays
 * in the code; this only decides whether a person is shown it as a
 * destination of its own.
 *
 * ⚠️ Gate every entry point, not just the rail row. There are five: the rail
 * row, the /start checklist track, the /start "Page analysis" tab, the
 * /start analyze stream, and the two welcome-tutorial steps that send a new
 * owner to open the panel. Hiding the row alone leaves the tutorial
 * instructing people to click something that isn't there.
 *
 * ⚠️ It has to be NEXT_PUBLIC because those gates are client components (the
 * rail, the lead panel tabs, the checklist). A server-only variable would
 * leave them rendering a row whose data never arrives.
 *
 * The campaign build, the analyst, and chat's `inspect_website` still read
 * pages — that's part of judging a campaign or answering a question, not
 * this standalone destination, so they stay ungated.
 *
 * Set NEXT_PUBLIC_LANDING_PAGE_ENABLED=true to enable. Absent or anything
 * else means off, same pattern as competitorResearchEnabled.js.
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
