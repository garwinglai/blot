/**
 * Somebody opened /start. Record it, before they have typed anything.
 *
 * This is the top of the funnel and the only place it exists. Without it the
 * first thing we know about a visitor is the moment they hand over an email —
 * which means the largest group of people in onboarding, the ones who look at
 * the form and leave, are invisible, and "how many people start onboarding" has
 * no answer at all.
 *
 * ⚠️ IT WRITES A REAL `onboarding_leads` ROW, NOT AN ANALYTICS EVENT, AND THAT IS
 * THE POINT. The row is minted with the same cookie the rest of the flow uses,
 * so when this person comes back and types their email it is the SAME ROW that
 * gets the email, the analysis and eventually `claimed_by`. One record from
 * landing to account, which is what makes "where did they stop" answerable for
 * every visitor rather than only the ones who converted.
 *
 * ⚠️ NO BotID CHECK HERE, DELIBERATELY, AND IT IS NOT AN OVERSIGHT. checkBotId
 * bills per call, and this endpoint spends nothing on the way through — the
 * expensive doors (/lead POST, /analyze) keep their own checks, and a bot that
 * gets an arrived row has obtained a row with no email, no website and no crawl.
 * Being called from the client is itself the filter that matters: a crawler that
 * does not run JavaScript never reaches this, so the count stays close to real
 * humans without paying for a challenge.
 *
 * ⚠️ IT MUST NEVER CREATE A SECOND ROW FOR A VISITOR WHO HAS ONE. Returning
 * early on an existing cookie is what stops a refresh from forking someone's
 * session away from the analysis they already have.
 */

import { NextResponse } from "next/server";
import { clientIp, hashIp, readLeadToken, setLeadCookie } from "@/lib/onboarding/leadToken";
import { createLead, getLead } from "@/lib/onboarding/leadStore";
import { ARRIVED } from "@/lib/onboarding/leadStages";

export async function POST(request) {
  /**
   * ⚠️ AN EXISTING ROW WINS, CLAIMED OR NOT. For an unclaimed row this is a
   * refresh and there is nothing to do. For a CLAIMED one the visitor already
   * has an account, and minting them a fresh arrived row would put a signed-up
   * customer back at the top of the funnel every time they opened the page —
   * inflating the count with the very people who finished.
   */
  const existingToken = readLeadToken(request);
  if (existingToken && (await getLead(existingToken))) {
    return NextResponse.json({ ok: true, created: false });
  }

  /**
   * ⚠️ THE ip_hash IS SET NOW, BECAUSE THE RATE LIMIT WILL READ IT LATER. When
   * this row is converted into a real start, lead/route.js meters it — and
   * updateLead's whitelist cannot write ip_hash, so a row that arrives without
   * one can never be counted against its origin again.
   */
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
