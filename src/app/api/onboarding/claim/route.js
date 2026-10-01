/**
 * POST /api/onboarding/claim — the claim, for the path /auth/callback never sees.
 *
 * The work lives in services/onboarding/claimLead.js, because /auth/callback runs
 * it too, before it decides where to send a new account. This route covers the
 * other way in: an email confirmation link opened in a different browser, which
 * never touches the callback. ClaimLead in the platform layout calls it.
 *
 * ⚠️ The cookie is checked first. The layout fires this once per session for every
 * user, most of whom never saw /start, so the no-lead case must cost only a cookie
 * read, with no auth round trip and no query.
 */

import { NextResponse, after } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { clearLeadCookie, readLeadToken } from "@/lib/onboarding/leadToken";
import { claimLeadForUser } from "@/services/onboarding/claimLead";
import { readFactsForUser } from "@/services/brand/readBusinessFacts";
import { createAdminClient } from "@/services/database/admin";

// The logo fetch, the shot renders and three table writes.
// 300: the deep read of their site runs in after() (see auth/callback).
export const maxDuration = 300;

export async function POST(request) {
  const token = readLeadToken(request);
  if (!token) return NextResponse.json({ claimed: false, reason: "no_lead" });

  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const result = await claimLeadForUser({ supabase, user, token });
  if (result?.claimed) after(() => readFactsForUser(createAdminClient(), user.id));

  const response = NextResponse.json(result);

  /**
   * The cookie has done its job whether the claim landed or the row was already
   * taken. Leaving it would hand the next person on a shared browser a claimed
   * row to try to claim again.
   *
   * ⚠️ Except when the claim was refused for being the wrong account. An existing
   * customer who walks through /start while signed in trips this on their next
   * page load. The lead is still unclaimed and belongs to the account they are
   * about to create, so clearing the cookie would lose that onboarding.
   */
  if (result?.reason === "account_not_empty") return response;

  return clearLeadCookie(response);
}
