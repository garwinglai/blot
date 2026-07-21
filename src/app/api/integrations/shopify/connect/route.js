/**
 * Shopify OAuth Connect
 * GET /api/integrations/shopify/connect?shop=mystore.myshopify.com
 *
 * Initiates the OAuth flow by redirecting to Shopify's authorization page
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { validateShopDomain, buildShopifyAuthUrl, encodeShopifyState } from "@/services/integrations/shopify";

export async function GET(request) {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL;

  try {
    const { user, error } = await getAuthUser();
    if (error || !user) {
      return NextResponse.redirect(new URL("/login", baseUrl));
    }

    // Get and validate shop URL from query params
    const { searchParams } = new URL(request.url);
    const shopParam = searchParams.get("shop");
    const shop = validateShopDomain(shopParam);

    if (!shop) {
      return NextResponse.redirect(
        new URL("/settings?error=invalid_shop_url", baseUrl)
      );
    }

    // HMAC-signed state carries shop + user ID so the callback needs no cookies
    // (they get dropped on the popup's cross-site redirect back from Shopify).
    const state = encodeShopifyState(shop, user.id);

    const authUrl = buildShopifyAuthUrl(shop, state);
    return NextResponse.redirect(authUrl);
  } catch (err) {
    console.error("[Shopify Connect] Error:", err);
    return NextResponse.redirect(
      new URL("/settings?error=shopify_connect_failed", baseUrl)
    );
  }
}
