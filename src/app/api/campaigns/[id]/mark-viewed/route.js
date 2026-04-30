/**
 * POST /api/campaigns/[id]/mark-viewed
 *
 * Stamps campaign_plans.last_viewed_at = now() for the current user's plan
 * matching this Meta campaign id. Drives the editorial Overview's
 * "Since you last checked" detector window.
 *
 * No body. 204 on success. No-op (still 204) when no plan exists yet —
 * a Meta-imported campaign without an inferred plan has nothing to stamp.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function POST(_request, { params }) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: metaCampaignId } = await params;
  if (!metaCampaignId) {
    return NextResponse.json({ error: "Missing campaign id" }, { status: 400 });
  }

  await supabase
    .from("campaign_plans")
    .update({ last_viewed_at: new Date().toISOString() })
    .eq("user_id", user.id)
    .eq("campaign_id", metaCampaignId);

  return new NextResponse(null, { status: 204 });
}
