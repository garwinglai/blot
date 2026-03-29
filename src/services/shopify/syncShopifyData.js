/**
 * Core Shopify data sync — fetches traffic + orders with line items,
 * persists snapshots and per-product sales.
 * Used by /api/shopify/sync (stale-on-load refresh).
 */

import { getTrafficOverview, getTrafficSources } from "@/services/shopify/analytics";
import { fetchOrdersWithLineItems } from "@/services/shopify/revenue";
import { saveProductSales } from "@/services/shopify/productSales";

/**
 * Sync all Shopify data for a user. Fetches traffic + orders in parallel,
 * saves snapshots, updates business_profiles and shopify_products.
 */
export async function syncShopifyData(supabase, userId, shop, token, currency) {
  const [trafficResult, ordersResult] = await Promise.allSettled([
    Promise.all([getTrafficOverview(shop, token), getTrafficSources(shop, token)]),
    fetchOrdersWithLineItems(shop, token),
  ]);

  // Save traffic snapshot + update business_profiles
  if (trafficResult.status === "fulfilled") {
    const [traffic, sources] = trafficResult.value;
    if (!traffic?.unavailable) {
      await supabase.from("analytics_snapshots").insert({
        user_id: userId, snapshot_type: "traffic", data: { traffic, sources },
      });
      await supabase.from("business_profiles").update({
        traffic_overview: traffic, traffic_sources: sources,
        traffic_fetched_at: new Date().toISOString(),
      }).eq("user_id", userId);
    }
  }

  // Save revenue snapshot + per-product sales + update business_profiles
  if (ordersResult.status === "fulfilled") {
    const { revenue, orderCount, aov, productSales } = ordersResult.value;
    await supabase.from("analytics_snapshots").insert({
      user_id: userId, snapshot_type: "revenue",
      data: { revenue, orderCount, aov, currency },
    });
    await supabase.from("business_profiles").update({
      monthly_revenue_cents: Math.round(revenue * 100),
      monthly_order_count: orderCount,
      aov_cents: Math.round(aov * 100),
      revenue_currency: currency,
      revenue_fetched_at: new Date().toISOString(),
    }).eq("user_id", userId);
    await saveProductSales(supabase, userId, productSales);
  }

  return {
    traffic: trafficResult.status === "fulfilled",
    orders: ordersResult.status === "fulfilled",
  };
}
