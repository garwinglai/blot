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

/**
 * PATCH /api/campaigns/[id]
 *
 * Edit a campaign row. Currently the only editable field is `product_id` — the
 * product this campaign is selling. Linking a product (with its margin) is what
 * lets the analyzer judge real profit instead of return on ad spend alone. Pass
 * product_id: null to unlink. UUID only (we update a known campaign by its id).
 */
export async function PATCH(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    if (!id || !UUID_RE.test(id)) {
      return NextResponse.json({ error: "A campaign id is required" }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    if (!("product_id" in body)) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }
    const productId = body.product_id;

    // Linking (not unlinking): the product must exist and belong to the user.
    if (productId !== null) {
      if (typeof productId !== "string" || !UUID_RE.test(productId)) {
        return NextResponse.json({ error: "Invalid product id" }, { status: 400 });
      }
      const { data: product } = await supabase
        .from("products")
        .select("id")
        .eq("user_id", user.id)
        .eq("id", productId)
        .maybeSingle();
      if (!product) {
        return NextResponse.json({ error: "Product not found" }, { status: 404 });
      }
    }

    const { data: campaign, error } = await supabase
      .from("campaigns")
      .update({ product_id: productId, updated_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .eq("id", id)
      .select("*")
      .maybeSingle();

    if (error) {
      console.error("[campaigns/patch]", error);
      return NextResponse.json({ error: "Failed to update campaign" }, { status: 500 });
    }
    if (!campaign) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }

    return NextResponse.json({ campaign });
  } catch (err) {
    console.error("[campaigns/patch]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
