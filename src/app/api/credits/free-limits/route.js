/**
 * GET /api/credits/free-limits
 *
 * On-click pre-check for the free-plan count limits (1 campaign push, 1 analysis
 * run). Returns the SAME decision the push/report server gates enforce, so the
 * client can block the action BEFORE firing it — no launch-modal flash, instant
 * subscribe prompt. Subscribers: both false.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { isFreeCampaignPushBlocked, isFreeAnalysisBlocked } from "@/lib/billing/creditGate";

export const runtime = "nodejs";

export async function GET() {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [campaignBlocked, analysisBlocked] = await Promise.all([
    isFreeCampaignPushBlocked(user.id, supabase),
    isFreeAnalysisBlocked(user.id, supabase),
  ]);

  return NextResponse.json({ campaignBlocked, analysisBlocked });
}
