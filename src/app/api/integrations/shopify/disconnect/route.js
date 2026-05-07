/**
 * Shopify OAuth Disconnect
 * POST /api/integrations/shopify/disconnect
 *
 * Revokes Shopify access token, removes integration record, and clears any
 * Shopify-sourced economics fields so stale data doesn't masquerade as live
 * after disconnect (e.g. AOV that was synced from Shopify orders).
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { revokeShopifyToken } from "@/services/integrations/shopify";

/**
 * Clear business_economics fields that came from Shopify. Source-gated:
 * manually-entered values (aov_source / margin_source = "manual") are kept;
 * only Shopify-derived values are nulled. Revenue stats are unconditionally
 * cleared because they have no manual-entry path. Best-effort — failures
 * are logged but don't block the disconnect itself.
 */
async function clearShopifySourcedEconomics(supabase, userId) {
  const { data: economics, error: readErr } = await supabase
    .from("business_economics")
    .select("aov_source, margin_source")
    .eq("user_id", userId)
    .maybeSingle();
  if (readErr || !economics) return;

  const update = {};
  if (economics.aov_source && economics.aov_source.startsWith("shopify_")) {
    update.aov_cents_override = null;
    update.aov_cents = null;
    update.aov_source = null;
    update.aov_sample_size = null;
    update.aov_window_days = null;
    update.aov_breakdown = {};
    update.aov_last_synced_at = null;
  }
  if (economics.margin_source && economics.margin_source.startsWith("shopify_")) {
    update.profit_margin_percent = null;
    update.margin_source = null;
  }
  // Revenue stats only land here from Shopify hydration; clear unconditionally.
  update.monthly_revenue_cents = null;
  update.monthly_order_count = null;
  update.revenue_currency = null;
  update.revenue_fetched_at = null;

  const { error: updateErr } = await supabase
    .from("business_economics")
    .update(update)
    .eq("user_id", userId);
  if (updateErr) {
    console.warn("[Shopify Disconnect] economics clear failed:", updateErr.message);
  }
}

export async function POST() {
  try {
    const { user, error, supabase } = await getAuthUser();

    if (error || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Get Shopify integration to revoke token
    const { data: integration } = await supabase
      .from("user_integrations")
      .select("id, access_token, metadata")
      .eq("user_id", user.id)
      .eq("platform", "shopify")
      .single();

    // Clear Shopify-sourced economics first so stale data doesn't linger if
    // the rest of the disconnect succeeds. Best-effort — a failure here is
    // logged but doesn't block the user from disconnecting.
    await clearShopifySourcedEconomics(supabase, user.id);

    // Always revoke token via Shopify API before deleting (security)
    if (integration?.access_token && integration?.metadata?.shop_domain) {
      await revokeShopifyToken(
        integration.metadata.shop_domain,
        integration.access_token
      );
    }

    // Delete integration record
    const { error: deleteError } = await supabase
      .from("user_integrations")
      .delete()
      .eq("user_id", user.id)
      .eq("platform", "shopify");

    if (deleteError) {
      console.error("[Shopify Disconnect] Failed to delete:", deleteError);
      return NextResponse.json({ error: "Failed to disconnect" }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[Shopify Disconnect] Error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
