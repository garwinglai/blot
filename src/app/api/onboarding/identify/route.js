/**
 * POST /api/onboarding/identify — one page, four seconds, "is this your website?"
 *
 * Exists so the expensive analysis never runs on the wrong site. One page is cheap
 * enough to spend on a confirmation: their logo, their name, and a sentence about
 * what they sell.
 *
 * The read lives in services/brand/readBusinessIdentity.js, shared with the free
 * tools, so one URL is described the same way everywhere. This route owns the
 * session and the persistence.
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
   * Start the speed read now. A cold PageSpeed pass runs to 35 seconds and the
   * landing-page audit waits on it, so measuring while the visitor reads the
   * confirm card saves them that wait.
   *
   * Best effort. primeSpeed is fire and forget and this instance can freeze once
   * it returns, so /prefetch primes it too with real runway. primeSpeed skips a
   * URL that already has a fresh row, so priming twice costs one measurement.
   *
   * Above both branches on purpose: the warmed path returns fastest and leaves the
   * most confirm-card time to spend.
   */
  primeSpeed(url);

  /**
   * Already identified this site, usually by /prefetch while the visitor typed
   * their email. This is the common path, and a reload must not pay for the page.
   *
   * ⚠️ It must still advance the stage to confirm_site, because the admin funnel
   * reads that column. Only ever forwards: a row at `analyzing` or beyond is
   * resuming, and rewinding it would send them back to a card they answered.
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
