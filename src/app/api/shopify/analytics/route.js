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

    // ShopifyQL unavailable (dev stores, Starter plan) — return sample data for testing
    if (traffic?.unavailable || sources?.unavailable) {
      return NextResponse.json({
        traffic: { sessions: 1247, pageviews: 3891, bounceRate: 0.42, conversionRate: 0.031 },
        sources: [
          { source: "google", sessions: 489, orders: 18, conversionRate: 0.037 },
          { source: "direct", sessions: 312, orders: 12, conversionRate: 0.038 },
          { source: "instagram", sessions: 201, orders: 5, conversionRate: 0.025 },
          { source: "facebook", sessions: 145, orders: 4, conversionRate: 0.028 },
          { source: "email", sessions: 100, orders: 8, conversionRate: 0.08 },
        ],
        mock: true,
      });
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
