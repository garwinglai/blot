/**
 * POST /api/onboarding/prefetch — read their site while they type their email.
 *
 * The form asks for the website first and the email second (see StartCard), so
 * the read can run while the visitor types their email. /identify then
 * short-circuits on `identity.source_url === url` and returns the row it has.
 *
 * A nicety that must never be visible. Nothing on the client waits for this,
 * branches on it, or reports its failure, so every refusal below returns 204.
 *
 * ⚠️ One extra page per visitor, ever. The guard is `lead.identity` already being
 * set, so a row is warmed at most once. The only added spend is one Firecrawl page
 * for someone who types a valid domain and then abandons the form.
 *
 * ⚠️ It does not touch `stage`. The visitor has not submitted anything, and the
 * funnel is read off that column (see leadStages.js).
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
 * In-flight tokens, because blur fires more than once and the second request can
 * arrive before the first has written an identity. Per instance, so not a
 * guarantee. The row check is what bounds the spend.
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

  // ⚠️ The one-read guard is deliberately "any identity", not "this URL's
  // identity". Checking source_url would warm a fresh page for every domain typed
  // and corrected. A visitor who changes their mind pays at /identify.
  if (lead.identity) return noop();

  // The lead POST refuses a domain that already belongs to an account, so
  // reading it here would be a page spent on a flow that is about to stop. Same
  // check, one screen earlier. Never fatal: it reports "no" on its own errors.
  if ((await websiteHasAccount(url)).exists) return noop();

  if (inFlight.has(token)) return noop();
  inFlight.add(token);

  /**
   * The speed measurement gets real runway here. A cold PageSpeed pass runs to 35
   * seconds and the landing-page audit waits on it. primeSpeed is fire and forget,
   * but this handler then awaits a Firecrawl scrape, so the instance stays alive.
   * /identify primes it too, best effort, for a visitor who never blurred the field.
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

    // A dead address is the visitor's typo to fix, and /identify is where they
    // find out. Storing nothing leaves that path unchanged.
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
