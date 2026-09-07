/**
 * The pre-signup landing page read: how fast it loads, and nothing else.
 *
 * ⚠️ THIS REPLACED A FULL auditLandingPage CALL AND THE REASON IS 85 SECONDS.
 * Measured live on nike.com: `[onboarding/analyze] timing page: 85112ms`, and the
 * total for the whole flow was 85113ms — the page track WAS the wait, on its own,
 * with the brand track finished and idle behind it. What cost that was a
 * two-viewport full-page scrape (each with four seconds of deliberate waiting for
 * cookie banners to appear so they could be dismissed) followed by a `premium`
 * vision call over up to fourteen image tiles.
 *
 * ⚠️ AND THE VISITOR WAS NOT ALLOWED TO READ MOST OF WHAT THAT BOUGHT.
 * leadStore.toPublicAudit strips `findings` server-side before the row reaches a
 * browser — that is the signup wall, deliberately. So the single most expensive
 * thing in the flow was being computed in front of somebody, while they watched a
 * checklist, to produce output we then withheld from them. It still gets
 * computed, in the app, after they have an account and nobody is watching a
 * spinner.
 *
 * ⚠️ SPEED IS THE RIGHT HALF TO KEEP AND IT IS ALMOST FREE. It is Google's
 * number rather than ours, so this audience can check it; it costs no Firecrawl
 * page and no model call; and /identify and /prefetch already start the
 * measurement the moment they learn the URL, a whole confirmation card earlier,
 * so by the time this asks the usual answer is a stored row that returns
 * instantly.
 *
 * ⚠️ THE STATUS IS `speed_only`, NOT `ok`, AND THAT MATTERS DOWNSTREAM. Three
 * places branch on it: LeadAuditReport renders a different layout, claimAudit
 * refuses to write it into the account as though it were a finished audit, and
 * presentVerdict would otherwise read any non-"ok" status as a FAILURE and put a
 * red header over a perfectly good measurement.
 */

import { readSpeed, ROUTINE_WAIT_MS } from "@/services/analysis/pageSpeedCache";
import { isBlockedUrl } from "@/lib/utils/ssrf";
import { isWebUrl, normalizeWebUrl } from "@/lib/utils/webUrl";
// ⚠️ THE MARKER LIVES IN lib/onboarding/leadAuditShape, NOT HERE, because a
// client component needs the same predicate and importing this file to get it
// would pull pageSpeedCache and the Supabase admin client into the browser.
import { SPEED_ONLY } from "@/lib/onboarding/leadAuditShape";

/**
 * @param {string} url  the visitor's own address, already on the lead row
 * @param {object} [opts]
 * @param {number} [opts.wait]  ms to wait on a cold measurement before giving up
 * @returns {Promise<{status: string, url: string, speed: object|null}|null>}
 *   null only when the address is not one we can open at all. A measurement that
 *   fails still returns the shape with `speed: null`, because the tab has a
 *   signup wall on it that is worth showing either way — and "Google could not
 *   measure this from here" is an honest thing to put on screen, where a missing
 *   tab is just a hole.
 */
export async function readLeadPageSpeed(url, { wait = ROUTINE_WAIT_MS } = {}) {
  const target = normalizeWebUrl(url);
  if (!isWebUrl(target) || isBlockedUrl(target)) return null;

  const startedAt = Date.now();
  const speed = await readSpeed(target, { wait }).catch((err) => {
    console.warn("[readLeadPageSpeed] speed read failed:", err.message);
    return null;
  });
  console.log(`[readLeadPageSpeed] ${target} in ${Date.now() - startedAt}ms (measured: ${Boolean(speed)})`);

  return { status: SPEED_ONLY, url: target, speed: speed || null };
}
