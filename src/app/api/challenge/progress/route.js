/**
 * GET /api/challenge/progress — is this account in the challenge, how far along
 * are the rules, and how much have the ads made back?
 *
 * Enrollment is DERIVED, not stored: the Stripe subscription's start date, its
 * interval, the account's own offer window, and the first day a Blot campaign
 * spent are enough to say whether someone joined and when their term ends. No
 * enrollment column, no migration.
 *
 * The math lives in challengeReport so the admin tracker computes the same
 * standing from the same code.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { computeChallengeProgress, NOT_ENROLLED } from "@/lib/billing/challengeReport";

export const runtime = "nodejs";

export async function GET(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) return NextResponse.json(NOT_ENROLLED);

  const { data: uc } = await supabase
    .from("user_credits")
    .select("plan, subscription_status, stripe_subscription_id")
    .eq("user_id", user.id)
    .maybeSingle();

  const progress = await computeChallengeProgress({
    supabase,
    userId: user.id,
    accountCreatedAt: user.created_at,
    plan: uc?.plan,
    stripeSubscriptionId: uc?.stripe_subscription_id,
    // Researching a close rate costs a paid web-search call, so it only runs
    // when the user actually opens the tracker, never on a background load.
    allowResearch: new URL(request.url).searchParams.get("estimate") === "1",
  });

  return NextResponse.json(progress);
}
