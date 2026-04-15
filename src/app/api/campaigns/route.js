/**
 * GET /api/campaigns — List campaigns for the current user.
 * Joins campaign_health_scores for health badge data.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function GET() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: campaigns, error } = await supabase
      .from("campaigns")
      .select("id, name, status, source, meta_campaign_id, product_id, created_at, updated_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      console.error("[campaigns/list]", error);
      return NextResponse.json({ error: "Failed to fetch campaigns" }, { status: 500 });
    }

    // Batch-fetch health scores for campaigns with a Meta campaign ID
    const metaIds = campaigns
      .map((c) => c.meta_campaign_id)
      .filter(Boolean);

    let healthMap = {};
    if (metaIds.length > 0) {
      const { data: healthRows } = await supabase
        .from("campaign_health_scores")
        .select("campaign_id, composite_health")
        .eq("user_id", user.id)
        .in("campaign_id", metaIds);

      if (healthRows) {
        for (const row of healthRows) {
          healthMap[row.campaign_id] = row.composite_health;
        }
      }
    }

    const enriched = campaigns.map((c) => ({
      ...c,
      health: c.meta_campaign_id ? (healthMap[c.meta_campaign_id] || "unknown") : null,
    }));

    return NextResponse.json({ campaigns: enriched });
  } catch (err) {
    console.error("[campaigns/list]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
