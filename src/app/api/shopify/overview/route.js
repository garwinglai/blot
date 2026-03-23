/**
 * Shopify Overview API
 * GET /api/shopify/overview
 *
 * Returns revenue, order count, AOV, and recent orders via Shopify REST API
 */

import { NextResponse } from "next/server";
import { getIntegration } from "@/lib/utils/getIntegration";
import { createShopifyClient } from "@/services/integrations/shopify";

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

    const client = createShopifyClient(shop, token);

    // Fetch orders from last 30 days with server-side pagination
    const since = new Date();
    since.setDate(since.getDate() - 30);

    // Fetch up to 250 most recent orders (sufficient for 30-day SMB window)
    // Single-page fetch avoids pagination complexity with Shopify's cursor-based API
    const data = await client.getOrders({
      status: "any",
      limit: "250",
      created_at_min: since.toISOString(),
      fields: "id,name,total_price,created_at,customer,financial_status",
      order: "created_at DESC",
    });
    const allOrders = data.orders || [];

    // Filter to only paid/completed orders for revenue calculation
    const paidOrders = allOrders.filter(
      (o) => o.financial_status === "paid" || o.financial_status === "partially_paid"
    );

    const revenue = paidOrders.reduce(
      (sum, o) => sum + parseFloat(o.total_price || 0),
      0
    );
    const orderCount = paidOrders.length;
    const aov = orderCount > 0 ? revenue / orderCount : 0;

    // Recent orders (last 10)
    const recentOrders = allOrders.slice(0, 10).map((o) => ({
      id: o.id,
      orderNumber: o.name?.replace("#", ""),
      total: parseFloat(o.total_price || 0),
      customerName: o.customer
        ? `${o.customer.first_name || ""} ${o.customer.last_name || ""}`.trim()
        : null,
      createdAt: o.created_at,
      status: o.financial_status,
    }));

    return NextResponse.json({
      revenue: Math.round(revenue * 100) / 100,
      orderCount,
      aov: Math.round(aov * 100) / 100,
      currency,
      recentOrders,
    });
  } catch (err) {
    console.error("[Shopify Overview] Error:", err);

    // Handle 401 — token was revoked externally
    if (err.code === 401) {
      return NextResponse.json(
        { error: "Token revoked. Please reconnect Shopify." },
        { status: 401 }
      );
    }

    return NextResponse.json({ error: "Failed to fetch store data" }, { status: 500 });
  }
}
