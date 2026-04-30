/**
 * GET /api/campaigns/[id]/plan
 *
 * Look up the campaign_plans row for a campaign. Accepts either:
 *   - Meta campaign id (numeric) → matches campaign_plans.campaign_id
 *   - Blot campaign UUID (drafts, not yet pushed) → matches campaign_plans.campaign_entity_id
 *
 * Returns { plan } or { plan: null } when no plan exists yet.
 *
 * Used by useCampaignPlan() to drive the empty/loading/analyzed states in
 * the Overview Summary and Plan tab.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

    const isBlotUuid = UUID_RE.test(id);
    const filterField = isBlotUuid ? "campaign_entity_id" : "campaign_id";

    const { data: plan, error } = await supabase
      .from("campaign_plans")
      .select("*")
      .eq("user_id", user.id)
      .eq(filterField, id)
      .maybeSingle();

    if (error) {
      console.error("[campaigns/plan] fetch error:", error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ plan: plan || null });
  } catch (err) {
    console.error("[campaigns/plan] route error:", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
