/**
 * GET /api/campaigns/[id]/plan
 *
 * Look up the campaign_plans row for a campaign. Accepts either the Blot
 * campaign UUID (drafts, and anything holding the DB row's id) or the Meta
 * campaign id (numeric), for callers that only have the live campaign.
 *
 * Returns { plan } or { plan: null } when no plan exists yet. The resolution
 * itself lives in findCampaignPlan, where it can be tested — see the note there
 * on the column that nothing ever wrote.
 *
 * Used by useCampaignPlan() to drive the empty/loading/analyzed states in the
 * Overview Summary and Plan tab.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { findCampaignPlan } from "@/lib/ads/findCampaignPlan";

export async function GET(_request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
    }

    const { plan } = await findCampaignPlan(supabase, user.id, id);
    return NextResponse.json({ plan });
  } catch (err) {
    console.error("[campaigns/plan] route error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
