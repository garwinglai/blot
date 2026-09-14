/**
 * Somebody opened /start. Record it, before they have typed anything.
 *
 * This is the top of the funnel. Without it, visitors who look at the form and
 * leave are invisible.
 *
 * It writes a real `onboarding_leads` row, not an analytics event. The row uses
 * the same cookie as the rest of the flow, so the same row later gets the email,
 * the analysis and `claimed_by`. One record from landing to account.
 *
 * No BotID check here, deliberately. BotID bills per call and this endpoint
 * spends nothing. A bot gets a row with no email, no website and no crawl, and
 * the expensive doors (/lead POST, /analyze) keep their own checks. A crawler
 * that does not run JavaScript never calls this anyway.
 *
 * ⚠️ Never create a second row for a visitor who has one. Returning early on an
 * existing cookie stops a refresh from forking the session away from its analysis.
 */

import { NextResponse } from "next/server";
import { clientIp, hashIp, readLeadToken, setLeadCookie } from "@/lib/onboarding/leadToken";
import { createLead, getLead } from "@/lib/onboarding/leadStore";
import { ARRIVED } from "@/lib/onboarding/leadStages";

export async function POST(request) {
  // An existing row wins, claimed or not. A fresh arrived row for a claimed
  // visitor would count a signed-up customer as a new arrival.
  const existingToken = readLeadToken(request);
  if (existingToken && (await getLead(existingToken))) {
    return NextResponse.json({ ok: true, created: false });
  }

  // ⚠️ ip_hash must be set at creation. lead/route.js rate-limits this row when it
  // converts into a real start, and updateLead cannot write ip_hash later.
  const lead = await createLead({
    ipHash: hashIp(clientIp(request)),
    stage: ARRIVED,
  });

  // Never fatal. This endpoint exists to measure the flow, and a visitor must
  // not be stopped from using it because we failed to write down that they
  // showed up.
  if (!lead) return NextResponse.json({ ok: false, created: false });

  return setLeadCookie(NextResponse.json({ ok: true, created: true }), lead.token);
}
