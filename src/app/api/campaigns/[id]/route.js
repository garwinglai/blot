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
import { updateCampaign } from "@/services/meta/campaigns/write";
import { META_SYNCED_STATUSES } from "@/services/meta/campaigns/refreshStatuses";
import { rowsForUser } from "@/lib/ads/pixel/pixelIntegrationRows";
import { defaultAdAccountRow } from "@/lib/ads/meta/defaultAdAccount";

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
 * Edit a campaign row. Editable fields:
 *   - product_id — the product this campaign sells (with its margin, lets the
 *     analyzer judge real profit). Pass null to unlink.
 *   - name — the campaign's display name (user rename). Trimmed, non-empty,
 *     capped. The plan_data.campaign_name is updated separately by the client
 *     (that's what the Meta push reads).
 *
 * ⚠️ RENAMING A LIVE CAMPAIGN RENAMES IT ON META FIRST, and fails the whole edit if
 * Meta refuses. This used to be a local-only write, which was survivable only because
 * nothing ever read a name back from Meta. It does now, so a local-only rename would
 * appear to work and then silently revert on the next campaigns list load. Meta is
 * the authority; the way to agree with it is to tell it.
 *
 * A draft has no Meta id and a finished campaign is never read back, so both rename
 * locally with no call — see META_SYNCED_STATUSES.
 */
const NAME_MAX = 200;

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
    const hasProduct = "product_id" in body;
    const hasName = "name" in body;
    if (!hasProduct && !hasName) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }

    const updates = { updated_at: new Date().toISOString() };

    if (hasName) {
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (!name) {
        return NextResponse.json({ error: "Campaign name can't be empty" }, { status: 400 });
      }
      updates.name = name.slice(0, NAME_MAX);
    }

    if (hasProduct) {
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
      updates.product_id = productId;
    }

    // The row as it stands, so the rename knows whether this campaign is on Meta and
    // whether its name is one Meta will overwrite.
    const { data: existing } = await supabase
      .from("campaigns")
      .select("id, name, status, meta_campaign_id")
      .eq("user_id", user.id)
      .eq("id", id)
      .maybeSingle();
    if (!existing) {
      return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
    }

    if (hasName
      && updates.name !== existing.name
      && existing.meta_campaign_id
      && META_SYNCED_STATUSES.includes(existing.status)) {
      const { data: rows } = await rowsForUser(supabase, user.id, "id, access_token, ad_account_id, created_at, metadata");
      const token = defaultAdAccountRow(rows || [])?.access_token || null;
      if (!token) {
        return NextResponse.json(
          { error: "Meta account not connected, so the new name can't be saved there. Reconnect it in Settings." },
          { status: 422 },
        );
      }
      try {
        await updateCampaign(token, existing.meta_campaign_id, { name: updates.name });
      } catch (e) {
        // Refusing beats a rename that vanishes an hour later with no explanation.
        return NextResponse.json(
          { error: e?.message || "Meta wouldn't accept the new name. Try renaming it in Ads Manager." },
          { status: 502 },
        );
      }
    }

    const { data: campaign, error } = await supabase
      .from("campaigns")
      .update(updates)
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
