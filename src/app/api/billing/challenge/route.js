/**
 * GET /api/billing/challenge — is this account offered the money-back challenge?
 *
 * Its own endpoint rather than a field on /api/billing/status, because the
 * floating widget asks on every platform page load and status makes a live
 * Stripe call to resolve renewal dates. This reads two columns off one row.
 *
 * Returns { eligible: false } rather than a 4xx when signed out, so the widget
 * has one shape to handle: not eligible is not an error.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { isChallengeEligible } from "@/lib/billing/challengeEligibility";

export const runtime = "nodejs";

export async function GET() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ eligible: false });
  }

  const { data: uc } = await supabase
    .from("user_credits")
    .select("plan, subscription_status")
    .eq("user_id", user.id)
    .maybeSingle();

  return NextResponse.json({
    eligible: isChallengeEligible({
      plan: uc?.plan,
      subscriptionStatus: uc?.subscription_status,
    }),
  });
}
