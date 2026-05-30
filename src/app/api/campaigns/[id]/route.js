/**
 * GET /api/campaigns/[id]
 *
 * Single-row lookup for the campaign detail page. Accepts either:
 *   - Blot campaign UUID (drafts and pushed campaigns opened by UUID)
 *   - Meta numeric ID (deep links / external surfaces)
 *
 * Mirrors the list endpoint's health-score enrichment so the detail page
 * doesn't have to wait on /api/campaigns to find one row by .find().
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

    const isUuid = UUID_RE.test(id);
    const filterField = isUuid ? "id" : "meta_campaign_id";

    const { data: campaign, error } = await supabase
      .from("campaigns")
      .select("*")
      .eq("user_id", user.id)
      .eq(filterField, id)
      .maybeSingle();

    if (error) {
      console.error("[campaigns/get]", error);
      return NextResponse.json({ error: "Failed to fetch campaign" }, { status: 500 });
    }

    if (!campaign) {
      return NextResponse.json({ campaign: null }, { status: 404 });
    }

    let health = null;
    if (campaign.meta_campaign_id) {
      const { data: healthRow } = await supabase
        .from("campaign_health_scores")
        .select("composite_health")
        .eq("user_id", user.id)
        .eq("campaign_id", campaign.meta_campaign_id)
        .maybeSingle();
      health = healthRow?.composite_health || "unknown";
    }

    return NextResponse.json({ campaign: { ...campaign, health } });
  } catch (err) {
    console.error("[campaigns/get]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
