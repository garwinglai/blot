/**
 * Shopify Web Analytics API
 * GET /api/shopify/analytics
 *
 * Returns traffic overview + sources via ShopifyQL
 * Gracefully returns { unavailable: true } if ShopifyQL is not available (Starter plan)
 */

import { NextResponse } from "next/server";
import { getIntegration } from "@/lib/utils/getIntegration";
import { getTrafficOverview, getTrafficSources } from "@/services/shopify/analytics";

export async function GET() {
  try {
    const { integration, error, status } = await getIntegration("shopify");

    if (error) {
      return NextResponse.json({ error }, { status });
    }

    const shop = integration.metadata?.shop_domain;
    const token = integration.access_token;

    if (!shop) {
      return NextResponse.json({ error: "Missing shop domain" }, { status: 400 });
    }

    const [traffic, sources] = await Promise.all([
      getTrafficOverview(shop, token),
      getTrafficSources(shop, token),
    ]);

    // If either returns unavailable, the whole section is unavailable
    if (traffic?.unavailable || sources?.unavailable) {
      return NextResponse.json({ unavailable: true });
    }

    return NextResponse.json({ traffic, sources });
  } catch (err) {
    console.error("[Shopify Analytics] Error:", err);

    // Handle 401 — token was revoked externally
    if (err.code === 401) {
      return NextResponse.json({ error: "Token revoked. Please reconnect Shopify." }, { status: 401 });
    }

    return NextResponse.json({ error: "Failed to fetch analytics" }, { status: 500 });
  }
}
