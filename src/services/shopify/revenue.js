/**
 * Shopify revenue — fetch orders and compute revenue/AOV.
 * Shared by onboarding hydration and daily sync.
 */

import { createShopifyClient } from "@/services/integrations/shopify";

/**
 * Fetch revenue overview for last N days.
 *
 * Default 90d matches industry-standard AOV reporting (Klaviyo, Triple Whale,
 * Northbeam). 30d is too noisy for low-volume stores and misses bundle /
 * repurchase cycles common in DTC categories.
 *
 * Returns the raw `paidOrders` array alongside the aggregates so the AOV
 * cascade resolver can compute Meta-attributed AOV from the same fetch
 * without a second API call. landing_site / referring_site / note_attributes
 * are pulled here to support Meta attribution detection downstream.
 *
 * @returns {{ revenue, orderCount, aov, recentOrders, paidOrders, windowDays }}
 */
export async function fetchRevenueOverview(shop, accessToken, days = 90) {
  try {
  const client = createShopifyClient(shop, accessToken);

  const since = new Date();
  since.setDate(since.getDate() - days);

  const data = await client.getOrders({
    status: "any",
    limit: "250",
    created_at_min: since.toISOString(),
    fields: "id,name,total_price,created_at,customer,financial_status,landing_site,referring_site,note_attributes",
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
    paidOrders,
    windowDays: days,
  };
  } catch (err) {
    // Protected Customer Data not approved (403) — common on dev/partner stores
    if (err.code === 403 || err.message?.includes("protected customer data")) {
      return { unavailable: true };
    }
    throw err;
  }
}

/**
 * Fetch orders with line items for per-product sales aggregation.
 * Excludes `customer` field to avoid PCD 403 errors.
 *
 * Also returns `paidOrders` and `windowDays` so the AOV cascade can compute
 * shopify_all + shopify_meta candidates without a second API call. The Meta
 * attribution fields (landing_site / referring_site / note_attributes) are
 * pulled here too — they are not protected customer data.
 *
 * @returns {{ revenue, orderCount, aov, productSales, paidOrders, windowDays }}
 */
export async function fetchOrdersWithLineItems(shop, accessToken, days = 90) {
  const client = createShopifyClient(shop, accessToken);
  const since = new Date();
  since.setDate(since.getDate() - days);

  const data = await client.getOrders({
    status: "any",
    limit: "250",
    created_at_min: since.toISOString(),
    fields: "id,total_price,created_at,financial_status,line_items,landing_site,referring_site,note_attributes",
    order: "created_at DESC",
  });

  const paidOrders = (data.orders || []).filter(
    (o) => o.financial_status === "paid" || o.financial_status === "partially_paid"
  );

  const productMap = new Map();
  for (const order of paidOrders) {
    for (const item of order.line_items || []) {
      const key = String(item.product_id);
      if (!key || key === "null") continue;
      const existing = productMap.get(key) || { productId: key, title: item.title, unitsSold: 0, revenue: 0 };
      existing.unitsSold += item.quantity;
      existing.revenue += parseFloat(item.price) * item.quantity;
      productMap.set(key, existing);
    }
  }

  const revenue = paidOrders.reduce((sum, o) => sum + parseFloat(o.total_price || 0), 0);
  const orderCount = paidOrders.length;

  return {
    revenue: Math.round(revenue * 100) / 100,
    orderCount,
    aov: orderCount > 0 ? Math.round((revenue / orderCount) * 100) / 100 : 0,
    productSales: [...productMap.values()].sort((a, b) => b.revenue - a.revenue),
    paidOrders,
    windowDays: days,
  };
}
