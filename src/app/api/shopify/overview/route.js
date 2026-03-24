/**
 * Shopify Overview API
 * GET /api/shopify/overview
 *
 * Returns revenue, order count, AOV, and recent orders.
 */

import { NextResponse } from "next/server";
import { getIntegration } from "@/lib/utils/getIntegration";
import { fetchRevenueOverview } from "@/services/shopify/revenue";

export async function GET() {
  try {
    const { integration, error, status } = await getIntegration("shopify");

    if (error) {
      return NextResponse.json({ error }, { status });
    }

    const shop = integration.metadata?.shop_domain;
    const token = integration.access_token;
    const currency = integration.metadata?.currency || "USD";

    if (!shop) {
      return NextResponse.json({ error: "Missing shop domain" }, { status: 400 });
    }

    const result = await fetchRevenueOverview(shop, token);

    if (result.unavailable) {
      return NextResponse.json({ unavailable: true });
    }

    return NextResponse.json({ ...result, currency });
  } catch (err) {
    console.error("[Shopify Overview] Error:", err);

    if (err.code === 401 || err.code === 403) {
      return NextResponse.json(
        { error: "Token revoked. Please reconnect Shopify." },
        { status: 401 }
      );
    }

    return NextResponse.json({ error: "Failed to fetch store data" }, { status: 500 });
  }
}
