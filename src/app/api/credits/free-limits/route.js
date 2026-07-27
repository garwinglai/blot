/**
 * GET /api/credits/free-limits?planId=<optional>
 *
 * On-click pre-check for the free-plan count limits (1 campaign push, 1 analysis
 * run). Returns the SAME decision the push/report server gates enforce, so the
 * client can block the action BEFORE firing it — no launch-modal flash, instant
 * subscribe prompt. Pass planId for the campaign check so a retry of a plan that
 * already made a Meta campaign is correctly allowed. Subscribers: both false.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { isFreeCampaignPushBlocked, isFreeAnalysisBlocked } from "@/lib/billing/creditGate";

export const runtime = "nodejs";

export async function GET(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const planId = new URL(request.url).searchParams.get("planId");
  let planHasMetaCampaign = false;
  if (planId) {
    const { data: plan } = await supabase
      .from("campaign_plans")
      .select("campaign_entity_id, campaign_entity_ids")
      .eq("id", planId)
      .eq("user_id", user.id)
      .maybeSingle();
    planHasMetaCampaign = !!(
      plan?.campaign_entity_id ||
      (Array.isArray(plan?.campaign_entity_ids) && plan.campaign_entity_ids.length)
    );
  }

  const [campaignBlocked, analysisBlocked] = await Promise.all([
    isFreeCampaignPushBlocked(user.id, supabase, { planHasMetaCampaign }),
    isFreeAnalysisBlocked(user.id, supabase),
  ]);

  return NextResponse.json({ campaignBlocked, analysisBlocked });
}
