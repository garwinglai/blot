/**
 * POST /api/onboarding/identify — one page, four seconds, "is this your website?"
 *
 * ⚠️ THIS EXISTS SO THE EXPENSIVE READ IS NEVER RUN ON THE WRONG SITE. The full
 * analysis is up to nine page fetches, a PageSpeed run and four model calls, and
 * a visitor who fat-fingers their domain would otherwise watch all of it happen
 * to somebody else's business before finding out. One page is cheap enough to
 * spend on a confirmation and rich enough to make the confirmation meaningful:
 * their logo, their name, and a sentence about what they sell.
 *
 * ⚠️ THE READ ITSELF NOW LIVES IN services/brand/readBusinessIdentity.js, which
 * also carries the "a 404 is not a business" check this route used to own. The
 * three free tools ask the identical question before every analysis they run, and
 * two copies would mean one URL describing a business one way here and another
 * way to the tool that judges their ad against it. This route is the lead-flow
 * wrapper: it owns the session and the persistence, not the reading.
 */

import { NextResponse } from "next/server";
import { readBusinessIdentity } from "@/services/brand/readBusinessIdentity";
import { runWithUsageMeter } from "@/lib/billing/usageContext";
import { PUBLIC_SPEND_SOURCES } from "@/lib/billing/publicSpend";
import { readLeadToken } from "@/lib/onboarding/leadToken";
import { getLead, updateLead, publicLead } from "@/lib/onboarding/leadStore";
import { stageIndex } from "@/lib/onboarding/leadStages";
import { primeSpeed } from "@/services/analysis/pageSpeedCache";

// One Firecrawl page. Generous against a slow origin, nowhere near the 300s the
// full analysis needs.
export const maxDuration = 60;

export async function POST(request) {
  const token = readLeadToken(request);
  if (!token) return NextResponse.json({ error: "No session." }, { status: 400 });

  const lead = await getLead(token);
  if (!lead) return NextResponse.json({ error: "No session." }, { status: 400 });
  if (lead.claimed_by) return NextResponse.json({ lead: publicLead(lead) });

  const url = lead.website_url;
  if (!url) return NextResponse.json({ error: "No website on this session." }, { status: 400 });

  /**
   * ⚠️ THE SPEED READ STARTS HERE, NOT WHERE IT IS ASKED FOR, AND THE CONFIRM
   * CARD IS WHAT PAYS FOR IT. A cold PageSpeed pass runs to 35 seconds and the
   * landing-page audit blocks its vision call on one, so it is the single longest
   * thing in the analysis. Between this response and that call sits the "is this
   * your website?" card — however many seconds a human takes to read a sentence
   * and click yes, during which nothing else is happening. Measuring in that
   * window costs nothing; measuring afterwards costs the visitor 35 seconds.
   *
   * ⚠️ BEST EFFORT HERE, AND /prefetch IS WHERE IT ACTUALLY LANDS. primeSpeed is
   * fire and forget, and this route returns right after — a serverless instance
   * with nothing left to await can be frozen before the measurement gets
   * anywhere. The prefetch route primes it too and then awaits a Firecrawl
   * scrape, which gives it real runway. This call is the fallback for the visitor
   * who submitted without ever leaving the website field. Both are free and
   * primeSpeed skips a URL that already has a fresh row, so priming twice costs
   * one measurement at most.
   *
   * ⚠️ ABOVE BOTH BRANCHES ON PURPOSE. The warmed path below returns in a round
   * trip, which is exactly the visitor with the most confirm-card time left to
   * spend — priming only after the slow read would skip the person it helps most.
   */
  primeSpeed(url);

  /**
   * Already identified this site — a reload must not pay for the page again.
   *
   * ⚠️ THIS IS THE FAST PATH NOW, NOT THE EDGE CASE. /prefetch runs this same
   * read while the visitor is still typing their email, so for anyone who pauses
   * on the form the answer is already on the row and this returns in a round
   * trip instead of ten seconds.
   *
   * ⚠️ IT HAS TO MOVE THE STAGE, WHICH IT DID NOT USED TO. The stage was written
   * by the read below, so a warmed row reached the confirmation card still
   * reporting `identify` — and the admin funnel reads that column to say how far
   * somebody got. Anyone who dropped off at the confirm card would have been
   * counted as never having been shown one. Only ever forwards: a row already at
   * `analyzing` or beyond is resuming, and rewinding it would throw them back to
   * a card they answered.
   */
  if (lead.identity?.source_url === url) {
    const behind = stageIndex(lead.stage) < stageIndex("confirm_site");
    const current = behind ? await updateLead(token, { stage: "confirm_site" }) : lead;
    return NextResponse.json({ lead: publicLead(current || lead) });
  }

  // Pre-signup: one Firecrawl page + one fast-tier caption, for a visitor with
  // no account. Counted, never charged.
  const startedAt = Date.now();
  const read = await runWithUsageMeter(
    { publicSource: PUBLIC_SPEND_SOURCES.ONBOARDING, action: "identify" },
    () => readBusinessIdentity(url),
  );
  console.log(`[onboarding/identify] read ${url} in ${Date.now() - startedAt}ms (ok: ${read.ok})`);
  if (!read.ok) {
    // A dead page is the visitor's typo to fix (422 with a `dead` flag the panel
    // reads); anything else is the fetch failing on us (502).
    return NextResponse.json(
      read.dead ? { error: read.reason, dead: true } : { error: read.reason },
      { status: read.dead ? 422 : 502 },
    );
  }

  const updated = await updateLead(token, { identity: read.identity, stage: "confirm_site" });
  return NextResponse.json({ lead: publicLead(updated) });
}
