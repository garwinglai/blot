/**
 * Shopify OAuth Callback
 * GET /api/integrations/shopify/callback
 *
 * Handles the OAuth callback from Shopify, exchanges code for permanent token,
 * and stores the integration in the database
 */

import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getAuthUser } from "@/lib/utils/withAuth";
import { exchangeShopifyCode, createShopifyClient } from "@/services/integrations/shopify";

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL;

  try {
    // Validate required params
    if (!code || !state) {
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=shopify_invalid_callback", baseUrl)
      );
    }

    // Validate CSRF state token
    const cookieStore = await cookies();
    const storedState = cookieStore.get("shopify_oauth_state")?.value;

    if (!storedState || storedState !== state) {
      console.error("[Shopify Callback] State mismatch");
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=shopify_state_mismatch", baseUrl)
      );
    }

    cookieStore.delete("shopify_oauth_state");

    // Extract shop domain from the stored state (format: "uuid:shop.myshopify.com")
    // Use this instead of the query param to prevent shop domain tampering
    const shop = storedState.split(":").slice(1).join(":");
    if (!shop) {
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=shopify_invalid_state", baseUrl)
      );
    }

    // Get authenticated user
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=unauthorized", baseUrl)
      );
    }

    // Exchange code for permanent access token
    const { accessToken, scope } = await exchangeShopifyCode(shop, code);

    // Fetch shop info
    const client = createShopifyClient(shop, accessToken);
    const shopData = await client.getShop();
    const shopInfo = shopData.shop;

    // Delete any existing Shopify integrations for this user
    await supabase
      .from("user_integrations")
      .delete()
      .eq("user_id", user.id)
      .eq("platform", "shopify");

    // Insert new integration record — Shopify tokens are permanent, no expiry
    const { error: insertError } = await supabase
      .from("user_integrations")
      .insert({
        user_id: user.id,
        platform: "shopify",
        platform_user_id: String(shopInfo.id),
        platform_username: shopInfo.name,
        access_token: accessToken,
        scopes: scope ? scope.split(",") : [],
        is_active: true,
        connected_at: new Date().toISOString(),
        last_synced_at: new Date().toISOString(),
        metadata: {
          shop_domain: shop,
          shop_name: shopInfo.name,
          plan_name: shopInfo.plan_name,
          currency: shopInfo.currency,
        },
      });

    if (insertError) {
      console.error("[Shopify Callback] Failed to save integration:", insertError);
      return NextResponse.redirect(
        new URL("/settings/oauth-callback?error=shopify_save_failed", baseUrl)
      );
    }

    return NextResponse.redirect(
      new URL("/settings/oauth-callback?integration=shopify&status=connected", baseUrl)
    );
  } catch (err) {
    console.error("[Shopify Callback] Error:", err);
    return NextResponse.redirect(
      new URL(`/settings/oauth-callback?error=shopify_callback_failed&message=${encodeURIComponent(err.message)}`, baseUrl)
    );
  }
}
