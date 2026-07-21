/**
 * Shopify Sync API — stale-on-load refresh
 * POST /api/shopify/sync
 *
 * Called on platform load. Skips if data is fresh (<24h).
 * Fetches traffic + orders with line items, saves snapshots + per-product sales.
 */

import { getIntegration } from "@/lib/utils/getIntegration";
import { markIntegrationNeedsReconnect } from "@/services/integrations";
import { syncShopifyData } from "@/services/shopify/syncShopifyData";
import { syncProductCatalog } from "@/services/shopify/syncProductCatalog";
import { getBusinessEconomics } from "@/lib/db/businessEconomics";

const STALE_HOURS = 24;

export async function POST() {
  const { user, integration, supabase, error: intError, status } = await getIntegration("shopify");

  if (intError) {
    return Response.json({ skipped: true, reason: intError }, { status: status === 401 ? 401 : 200 });
  }

  const shop = integration.metadata?.shop_domain;
  const token = integration.access_token;
  const currency = integration.metadata?.currency || "USD";

  // Catalog refresh runs on every load — it's a single cheap GraphQL call and
  // keeps merchant-authored fields (description) current for creative
  // generation. Separate from the heavy traffic/orders sync below, which the
  // 24h staleness gate protects. Best-effort: a failure here must not block
  // the page or the heavy sync.
  try {
    await syncProductCatalog(supabase, user.id, shop, token);
  } catch (err) {
    // Opportunistic dead-token detection on app load (this call is skipped once
    // descriptions are backfilled, so the analysis cron is the reliable path).
    if (err.code === 401) await markIntegrationNeedsReconnect(supabase, integration);
    console.warn("[Shopify Sync] catalog refresh failed:", err.message);
  }

  // Check staleness — skip the heavy sync if data is fresh.
  // revenue_fetched_at lives on business_economics now.
  const economics = await getBusinessEconomics(supabase, user.id);

  if (economics?.revenue_fetched_at) {
    const lastFetched = new Date(economics.revenue_fetched_at);
    const hoursAgo = (Date.now() - lastFetched.getTime()) / (1000 * 60 * 60);
    if (hoursAgo < STALE_HOURS) {
      return Response.json({ skipped: true, reason: "fresh", hoursAgo: Math.round(hoursAgo) });
    }
  }

  try {
    const result = await syncShopifyData(supabase, user.id, shop, token, currency);
    return Response.json({ synced: true, ...result });
  } catch (err) {
    console.error("[Shopify Sync] Error:", err.message);
    return Response.json({ synced: false, error: err.message }, { status: 500 });
  }
}
