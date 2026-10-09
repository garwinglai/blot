/**
 * What kind of landing-page read is on a lead row.
 *
 * ⚠️ ITS OWN FILE BECAUSE A CLIENT COMPONENT ASKS THE QUESTION. LeadAuditReport
 * has to know which layout to draw, and importing the predicate from
 * services/onboarding/readLeadPageSpeed would drag pageSpeedCache, the Supabase
 * admin client and the SSRF list into the browser bundle to answer a one-line
 * string comparison. Nothing here imports anything.
 *
 * ⚠️ THE STRING IS WRITTEN INTO onboarding_leads.audit, SO IT IS STORED DATA AND
 * NOT A LOCAL FLAG. Rows carrying it outlive any deploy that renames it. If it
 * ever has to change, the readers have to accept both.
 */

/**
 * A read that measured the page and did not judge it — the pre-signup default
 * since 2026-09-06. The full audit runs after signup instead, because doing it
 * in front of a waiting stranger cost 85 seconds to produce findings the signup
 * wall then stripped out on the way to the browser.
 */
export const SPEED_ONLY = "speed_only";

/** True for that partial read, false for a real audit and for no audit at all. */
export const isSpeedOnly = (audit) => audit?.status === SPEED_ONLY;

/**
 * True only when Blot actually read and judged the page.
 *
 * ⚠️ NOT `!isSpeedOnly(audit)`. That is also true with no audit at all, which is
 * every lead while the landing page switch is off, and the finish card then told
 * every visitor "Nothing on your page needs fixing right now" about a page Blot
 * never opened. A failed read is not a read either.
 */
export const wasPageRead = (audit) => Boolean(audit) && !isSpeedOnly(audit) && audit.status === "ok";
