/**
 * POST /api/onboarding/prefetch — read their site while they type their email.
 *
 * ⚠️ THIS BUYS THE WHOLE OF STEP ONE FOR FREE, BECAUSE OF THE FIELD ORDER. The
 * form asks for the website first and the email second (see StartCard), so
 * between the moment a visitor finishes typing their domain and the moment they
 * click the button there is a genuine three-to-eight second window in which the
 * page is idle and the only input the read needs is already on screen. Doing the
 * read then rather than after the click is the difference between a ten second
 * wait and none: /identify short-circuits on `identity.source_url === url` and
 * returns the row it already has.
 *
 * ⚠️ IT IS A NICETY AND IT MUST NEVER BE VISIBLE. Nothing on the client waits for
 * this, branches on it, or reports its failure — a warm that does not land simply
 * means /identify pays for the page the way it always did. Every refusal below
 * returns 204, not an error, for the same reason.
 *
 * ⚠️ ONE EXTRA PAGE PER VISITOR, EVER, AND THAT IS THE WHOLE COST MODEL. The
 * guard is `lead.identity` already being set: a row that has been read once
 * cannot be warmed again, so a visitor who types three different domains warms
 * the first and pays normally for the rest. The only spend this adds over the old
 * flow is one Firecrawl page for somebody who types a valid domain and then
 * abandons the form — everyone who submits was going to cost that page anyway,
 * one screen later.
 *
 * ⚠️ IT DOES NOT TOUCH `stage`. The visitor has not submitted anything, and
 * moving them to `identify` would report someone who looked at the form and left
 * as having filled it in. The funnel is read off that column — see leadStages.js.
 */

import { NextResponse } from "next/server";
import { isBlockedBot } from "@/lib/security/botGate";
import { isBlockedUrl } from "@/lib/utils/ssrf";
import { isWebUrl, normalizeWebUrl } from "@/lib/utils/webUrl";
import { readBusinessIdentity } from "@/services/brand/readBusinessIdentity";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { PUBLIC_SPEND_SOURCES } from "@/lib/billing/publicSpend";
import { readLeadToken } from "@/lib/onboarding/leadToken";
import { getLead, updateLead } from "@/lib/onboarding/leadStore";
import { websiteHasAccount } from "@/lib/auth/websiteHasAccount";
import { primeSpeed } from "@/services/analysis/pageSpeedCache";

// One Firecrawl page, same as /identify. Generous against a slow origin.
export const maxDuration = 60;

/** Nothing to say and nothing went wrong. The client ignores this either way. */
const noop = () => new Response(null, { status: 204 });

/**
 * ⚠️ IN-FLIGHT TOKENS, BECAUSE BLUR FIRES MORE THAN ONCE. Tabbing out of the
 * website field, clicking back into it and tabbing out again is two requests for
 * the same row, and the second would arrive before the first has written an
 * identity for the row check below to see. Per instance, so it is not a
 * guarantee — the row check is what actually bounds the spend — but it catches
 * the case that actually happens, which is one person and one browser.
 */
const inFlight = new Set();

export async function POST(request) {
  if (await isBlockedBot(request, "onboarding/prefetch")) return noop();

  // No cookie means no row to write the answer onto, and minting one here would
  // let a form nobody submitted create leads. /arrive owns that.
  const token = readLeadToken(request);
  if (!token) return noop();

  const body = await request.json().catch(() => ({}));
  const url = normalizeWebUrl(typeof body.websiteUrl === "string" ? body.websiteUrl.trim() : "");
  if (!isWebUrl(url) || isBlockedUrl(url)) return noop();

  const lead = await getLead(token);
  if (!lead || lead.claimed_by) return noop();

  /**
   * ⚠️ THE ONE-READ GUARD, AND IT IS DELIBERATELY "ANY IDENTITY" RATHER THAN
   * "THIS URL'S IDENTITY". Checking the source_url would let one row warm a fresh
   * page for every domain somebody typed and corrected, which is exactly the
   * unbounded version of this feature. A row gets one free read; a visitor who
   * changes their mind pays for the second one at /identify like they used to.
   */
  if (lead.identity) return noop();

  // The lead POST refuses a domain that already belongs to an account, so
  // reading it here would be a page spent on a flow that is about to stop. Same
  // check, one screen earlier. Never fatal: it reports "no" on its own errors.
  if ((await websiteHasAccount(url)).exists) return noop();

  if (inFlight.has(token)) return noop();
  inFlight.add(token);

  /**
   * ⚠️ THE ONE PLACE THE SPEED MEASUREMENT GETS GUARANTEED RUNWAY. A cold
   * PageSpeed pass runs to 35 seconds and the landing-page audit blocks its
   * vision call on one, which makes it the longest single thing in the whole
   * analysis. It is fire and forget, so on a route that returns immediately the
   * instance can be frozen before it gets anywhere — but this handler then awaits
   * a Firecrawl scrape, so the measurement has the length of that scrape, and the
   * visitor's whole confirm card, to land in before anybody asks for it.
   *
   * /identify primes it too, for the visitor who never blurred the field. That
   * one is best effort; this one is the reason it usually works.
   *
   * Idempotent by contract: primeSpeed skips a URL that already has a fresh row.
   */
  primeSpeed(url);

  try {
    const startedAt = Date.now();
    const read = await runWithUsageMeter(
      { publicSource: PUBLIC_SPEND_SOURCES.ONBOARDING, action: "identify" },
      () => readBusinessIdentity(url),
    );
    console.log(`[onboarding/prefetch] read ${url} in ${Date.now() - startedAt}ms (ok: ${read.ok})`);

    // A dead address is the visitor's typo to fix and /identify is where they
    // find out, with a sentence and a form still in front of them. Storing
    // nothing means that path runs exactly as it did before.
    if (!read.ok) return noop();

    await updateLead(token, { identity: read.identity });
  } catch (err) {
    console.warn("[onboarding/prefetch] failed:", err.message);
  } finally {
    inFlight.delete(token);
  }

  return noop();
}

export function GET() {
  return NextResponse.json({ error: "POST only." }, { status: 405 });
}
