/**
 * The competitor-research kill switch.
 *
 * ⚠️ THE RETRIEVAL IS NOT GOOD ENOUGH TO SHOW ANYONE YET, AND THAT IS THE WHOLE
 * REASON THIS EXISTS. Measured on live runs for Blot itself: one run kept 1
 * advertiser out of 71; the next kept Zapier and Helium 10 — workflow automation
 * and Amazon seller software — beside a single real rival, and wrote the
 * report's headline advice about Zapier; the next dropped Madgicx, the one
 * genuine competitor, as "off topic" and kept a personal brand with two ads.
 * Every gate downstream is sound. What feeds them is a keyword search over ad
 * copy, and that cannot tell a peer from a stranger who used the same words.
 *
 * ⚠️ NOTHING IS DELETED. The engine, the four tables, the report components, the
 * discard ledger and every test stay exactly where they are — this decides only
 * whether a person is SHOWN the feature or can SPEND on it. The work to fix
 * retrieval (NAME → RESOLVE → READ) continues against the same code.
 *
 * ⚠️ IT HAS TO BE ONE SWITCH, NOT A REMOVED TAB. There are five independent ways
 * in: the signed-in panel tab, the pre-signup lead panel tab, the analysis
 * checklist row, the /start analyze stream that PAYS for a search before anyone
 * has signed up, and the claim path that copies a lead's research into an
 * owner's account. Hiding three of them is a feature that still ships from the
 * other two, and two of those two cost money.
 *
 * ⚠️ IT IS NEXT_PUBLIC BECAUSE THREE OF THE FIVE GATES ARE CLIENT COMPONENTS.
 * The panel tab list, the lead panel tab list and the checklist all render in
 * the browser. A server-only variable would leave them showing a tab whose API
 * now refuses to answer, which is worse than either state on its own.
 *
 * Set NEXT_PUBLIC_COMPETITOR_RESEARCH_ENABLED=true to bring the whole feature
 * back at once. Absent or anything else means off, so production hides it
 * without an env change and a developer opts in deliberately.
 *
 * ⚠️ THE AD LIBRARY IS A DIFFERENT FEATURE AND STAYS ON. The keyword search box
 * in the same panel, the `research_competitor_ads` chat tool and the saved-ads
 * routes all work and are untouched by this. Only "Blot's Research" — the run
 * that picks rivals for you — is gated.
 */
export const COMPETITOR_RESEARCH_ENABLED =
  process.env.NEXT_PUBLIC_COMPETITOR_RESEARCH_ENABLED === "true";

/**
 * What an API route says when a run is asked for while the feature is off.
 *
 * A plain 404 would read as a bug to anyone holding a stale tab. This says the
 * feature is off without implying the caller did something wrong.
 */
export const COMPETITOR_RESEARCH_OFF_MESSAGE =
  "Competitor research is turned off right now.";
