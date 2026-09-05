/**
 * GET /api/billing/trial — days left, and whether the trial is over.
 *
 * ⚠️ DELIBERATELY SMALLER THAN /api/billing/status, WHICH ALREADY KNOWS THIS.
 * That route calls Stripe (twice, on a scheduled plan change) to resolve renewal
 * dates. This one reads two rows and answers in a couple of milliseconds, which
 * matters because the whole app polls it: the floating countdown pill, the
 * billing panel, and — the reason it exists — the chat composer, which uses it
 * to block a send BEFORE the message goes anywhere.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getTrialRecord } from "@/lib/billing/trialStore";
import { trialState } from "@/lib/billing/trial";

export const runtime = "nodejs";

export async function GET() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: uc } = await supabase
    .from("user_credits")
    .select("plan, subscription_status")
    .eq("user_id", user.id)
    .maybeSingle();

  const { startedAt, extraDays } = await getTrialRecord({
    email: user.email,
    accountCreatedAt: user.created_at,
  });

  return NextResponse.json(
    trialState({
      startedAt,
      extraDays,
      plan: uc?.plan,
      subscriptionStatus: uc?.subscription_status,
    }),
  );
}
