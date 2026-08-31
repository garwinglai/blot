/**
 * POST /api/onboarding/claim — the claim, for the path /auth/callback never sees.
 *
 * ⚠️ THE WORK LIVES IN services/onboarding/claimLead.js, because the callback
 * runs it too and has to run it BEFORE it decides where to send a new account.
 * This route exists for the other way in: an email confirmation link opened in a
 * different browser, which never touches the callback at all. ClaimLead in the
 * platform layout calls it.
 *
 * ⚠️ THE COOKIE IS CHECKED BEFORE ANYTHING ELSE, AND THE ORDER IS THE POINT. The
 * layout fires this once per session for EVERY user, most of whom never saw
 * /start. Without a lead there is nothing to claim, so that case has to cost a
 * cookie read and nothing more — no auth round trip, no query.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { clearLeadCookie, readLeadToken } from "@/lib/onboarding/leadToken";
import { claimLeadForUser } from "@/services/onboarding/claimLead";

// The logo fetch, the shot renders and three table writes.
export const maxDuration = 120;

export async function POST(request) {
  const token = readLeadToken(request);
  if (!token) return NextResponse.json({ claimed: false, reason: "no_lead" });

  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const result = await claimLeadForUser({ supabase, user, token });

  // The cookie has done its job either way. Leaving it would hand the next
  // person on a shared browser a claimed row to re-claim.
  return clearLeadCookie(NextResponse.json(result));
}
