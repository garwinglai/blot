/**
 * Core Shopify data sync — fetches traffic + orders with line items,
 * persists snapshots and per-product sales.
 * Used by /api/shopify/sync (stale-on-load refresh).
 */

import { getTrafficOverview, getTrafficSources } from "@/services/shopify/analytics";
import { fetchOrdersWithLineItems } from "@/services/shopify/revenue";
import { aovFromOrders } from "@/services/shopify/aovFromOrders";
import { saveProductSales } from "@/services/shopify/productSales";
import { syncProductBasketAovs } from "@/services/shopify/syncProductBasketAovs";
import { upsertBusinessEconomics } from "@/lib/db/businessEconomics";
import { isMetaAttributedOrder } from "@/lib/utils/isMetaAttributedOrder";
import { resolveAovCascade } from "@/lib/db/aovCascade";

/**
 * Sync all Shopify data for a user. Fetches traffic + orders in parallel,
 * saves snapshots, updates business_profiles (traffic) and business_economics (revenue/AOV).
 */
export async function syncShopifyData(supabase, userId, shop, token, currency) {
  // Resolve business_profiles id (needed for economics upsert).
  const { data: bp } = await supabase
    .from("business_profiles")
    .select("id")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const businessId = bp?.id || null;

  const [trafficResult, ordersResult] = await Promise.allSettled([
    Promise.all([getTrafficOverview(shop, token), getTrafficSources(shop, token)]),
    fetchOrdersWithLineItems(shop, token),
  ]);

  // Save traffic snapshot + update business_profiles (traffic stays here)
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

  // Save revenue snapshot + per-product sales + update business_economics.
  // AOV resolves through the multi-source cascade (shopify_meta > shopify_all)
  // — see src/lib/db/aovCascade.js for source ranking rationale.
  if (ordersResult.status === "fulfilled") {
    const { revenue, orderCount, aov, productSales, paidOrders, windowDays } = ordersResult.value;
    await supabase.from("analytics_snapshots").insert({
      user_id: userId, snapshot_type: "revenue",
      data: { revenue, orderCount, aov, currency },
    });
    if (businessId) {
      const shopifyAll = aovFromOrders(paidOrders, null, windowDays);
      const shopifyMeta = aovFromOrders(paidOrders, isMetaAttributedOrder, windowDays);
      const breakdown = {
        shopify_meta: shopifyMeta,
        shopify_all: shopifyAll,
      };
      const { winner, source } = resolveAovCascade(breakdown);

      const update = {
        monthly_revenue_cents: Math.round(revenue * 100),
        monthly_order_count: orderCount,
        revenue_currency: currency,
        revenue_fetched_at: new Date().toISOString(),
        aov_breakdown: breakdown,
      };
      if (source) {
        update.aov_cents = source.cents;
        update.aov_cents_override = source.cents;
        update.aov_source = winner;
        update.aov_sample_size = source.sample;
        update.aov_window_days = source.window_days;
        update.aov_last_synced_at = new Date().toISOString();
      } else {
        update.aov_cents = 0;
      }
      await upsertBusinessEconomics(supabase, userId, businessId, update);
    }
    await saveProductSales(supabase, userId, productSales);

    // Bundle-aware per-product basket AOV — writes products.aov_cents from
    // real basket totals so the strategist's break-even math reflects
    // cross-sell behavior. Runs after saveProductSales so any newly-imported
    // products have a row to update. Best-effort: a failure here doesn't
    // unwind the rest of the sync (revenue snapshot already persisted).
    try {
      await syncProductBasketAovs({ supabase, userId, paidOrders });
    } catch (err) {
      console.warn("[syncShopifyData] basket-AOV sync failed:", err.message);
    }
  }

  return {
    traffic: trafficResult.status === "fulfilled",
    orders: ordersResult.status === "fulfilled",
  };
}
