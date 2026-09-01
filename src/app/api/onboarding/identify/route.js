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

  // Already identified this site — a reload must not pay for the page again.
  if (lead.identity?.source_url === url) {
    return NextResponse.json({ lead: publicLead(lead) });
  }

  // Pre-signup: one Firecrawl page + one fast-tier caption, for a visitor with
  // no account. Counted, never charged.
  const read = await runWithUsageMeter(
    { publicSource: PUBLIC_SPEND_SOURCES.ONBOARDING, action: "identify" },
    () => readBusinessIdentity(url),
  );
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
