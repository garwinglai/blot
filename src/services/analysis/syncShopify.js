/**
 * Fetch Shopify orders for yesterday and return DB-ready row.
 */

import { fetchRevenueOverview } from "@/services/shopify/revenue";

/**
 * @param {string} shop - Shopify domain
 * @param {string} accessToken
 * @returns {Promise<object|null>} shopify_orders_daily row or null
 */
export async function syncShopifyOrders(shop, accessToken) {
  try {
    const result = await fetchRevenueOverview(shop, accessToken, 1);
    if (!result || result.unavailable) return null;

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);

    return {
      date: yesterday.toISOString().split("T")[0],
      order_count: result.orderCount || 0,
      revenue_cents: Math.round((result.revenue || 0) * 100),
      aov_cents: Math.round((result.aov || 0) * 100),
    };
  } catch (err) {
    console.error("[syncShopifyOrders] Failed:", err.message);
    return null;
  }
}
