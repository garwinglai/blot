/**
 * Shopify revenue overview — fetch orders and compute revenue/AOV.
 * Shared by /api/shopify/overview and /api/onboarding/shopify-hydrate.
 */

import { createShopifyClient } from "@/services/integrations/shopify";

/**
 * Fetch revenue overview for last N days.
 * @returns {{ revenue, orderCount, aov, currency, recentOrders }}
 */
export async function fetchRevenueOverview(shop, accessToken, days = 30) {
  try {
  const client = createShopifyClient(shop, accessToken);

  const since = new Date();
  since.setDate(since.getDate() - days);

  const data = await client.getOrders({
    status: "any",
    limit: "250",
    created_at_min: since.toISOString(),
    fields: "id,name,total_price,created_at,customer,financial_status",
    order: "created_at DESC",
  });

  const allOrders = data.orders || [];

  // Filter to paid/completed orders for revenue calculation
  const paidOrders = allOrders.filter(
    (o) => o.financial_status === "paid" || o.financial_status === "partially_paid"
  );

  const revenue = paidOrders.reduce(
    (sum, o) => sum + parseFloat(o.total_price || 0),
    0
  );
  const orderCount = paidOrders.length;
  const aov = orderCount > 0 ? revenue / orderCount : 0;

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

  return {
    revenue: Math.round(revenue * 100) / 100,
    orderCount,
    aov: Math.round(aov * 100) / 100,
    recentOrders,
  };
  } catch (err) {
    // Protected Customer Data not approved (403) — common on dev/partner stores
    if (err.code === 403 || err.message?.includes("protected customer data")) {
      return { unavailable: true };
    }
    throw err;
  }
}
