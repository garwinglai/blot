/**
 * Shopify Sync API — stale-on-load refresh
 * POST /api/shopify/sync
 *
 * Called on platform load. Skips if data is fresh (<24h).
 * Fetches traffic + orders with line items, saves snapshots + per-product sales.
 */

import { getIntegration } from "@/lib/utils/getIntegration";
import { syncShopifyData } from "@/services/shopify/syncShopifyData";

const STALE_HOURS = 24;

export async function POST() {
  const { user, integration, supabase, error: intError, status } = await getIntegration("shopify");

  if (intError) {
    return Response.json({ skipped: true, reason: intError }, { status: status === 401 ? 401 : 200 });
  }

  // Check staleness — skip if data is fresh
  const { data: bp } = await supabase
    .from("business_profiles")
    .select("revenue_fetched_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (bp?.revenue_fetched_at) {
    const lastFetched = new Date(bp.revenue_fetched_at);
    const hoursAgo = (Date.now() - lastFetched.getTime()) / (1000 * 60 * 60);
    if (hoursAgo < STALE_HOURS) {
      return Response.json({ skipped: true, reason: "fresh", hoursAgo: Math.round(hoursAgo) });
    }
  }

  const shop = integration.metadata?.shop_domain;
  const token = integration.access_token;
  const currency = integration.metadata?.currency || "USD";

  try {
    const result = await syncShopifyData(supabase, user.id, shop, token, currency);
    return Response.json({ synced: true, ...result });
  } catch (err) {
    console.error("[Shopify Sync] Error:", err.message);
    return Response.json({ synced: false, error: err.message }, { status: 500 });
  }
}
