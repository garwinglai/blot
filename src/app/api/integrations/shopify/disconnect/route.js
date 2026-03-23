/**
 * Shopify OAuth Disconnect
 * POST /api/integrations/shopify/disconnect
 *
 * Revokes Shopify access token and removes integration record
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { revokeShopifyToken } from "@/services/integrations/shopify";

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
