import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getValidToken } from "@/services/integrations";
import { fetchOrdersWithLineItems } from "@/services/shopify/revenue";
import { syncProductBasketAovs } from "@/services/shopify/syncProductBasketAovs";

const MAX_PRODUCTS = 20;

function parseCents(value) {
  if (value == null) return null;
  const num = parseFloat(value);
  return isNaN(num) ? null : Math.round(num * 100);
}

// Gross margin from Shopify's price + costPerItem, which we already import. Break-even
// (AOV × margin) rides on this, so we compute it here instead of leaving it at 0 and
// hoping the chat later asks. Conservative: a missing, zero, or implausible (≥ price)
// cost is "unknown", not "100% margin" — return null and let the null-gate ask.
function computeMarginPercent(priceCents, costCents) {
  if (!priceCents || priceCents <= 0) return null;
  if (costCents == null || costCents <= 0) return null;
  if (costCents >= priceCents) return null;
  return Math.round(((priceCents - costCents) / priceCents) * 100);
}

/**
 * POST /api/onboarding/select-products
 * Persists the products the user chose in SelectProductsStep. Products are held
 * in memory during Shopify hydration and only written to the DB here, so skipping
 * the step leaves no Shopify product rows behind.
 *
 * Body: { products: [ShopifyProduct, ...] } — raw product objects from
 *   hydrate result (id, title, handle, status, productType, variants, ...).
 * Returns { success, count, idMap: { [shopifyProductId]: dbUuid } }.
 */
export async function POST(request) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return NextResponse.json({ error }, { status: 401 });

  const { products } = await request.json();

  if (!Array.isArray(products)) {
    return NextResponse.json({ error: "products array required" }, { status: 400 });
  }

  if (products.length > MAX_PRODUCTS) {
    return NextResponse.json({ error: `Maximum ${MAX_PRODUCTS} products` }, { status: 400 });
  }

  const selectedIds = products.map((p) => p.id).filter(Boolean);

  let idMap = {};

  if (products.length > 0) {
    const rows = products.map((p) => ({
      user_id: user.id,
      shopify_product_id: p.id,
      title: p.title,
      description: typeof p.description === "string" ? p.description : null,
      status: p.status,
      // Shopify's productType is free-text (e.g. "Snowboards", "Apparel") and
      // doesn't map to our enum (physical_product / digital_product / service /
      // subscription) — leave null on import so the user picks explicitly via
      // the intake or Assets panel. See src/constants/productTypes.js.
      product_type: null,
      product_url: p.product_url || null,
      price_cents: parseCents(p.variants?.[0]?.price),
      cost_cents: parseCents(p.variants?.[0]?.costPerItem),
      margin_percent: computeMarginPercent(
        parseCents(p.variants?.[0]?.price),
        parseCents(p.variants?.[0]?.costPerItem)
      ),
      currency: p.variants?.[0]?.currency || "USD",
      variants: p.variants || [],
      selected_for_import: true,
      synced_at: new Date().toISOString(),
    }));

    const { data: upserted, error: upsertError } = await supabase
      .from("products")
      .upsert(rows, { onConflict: "user_id,shopify_product_id" })
      .select("id, shopify_product_id");

    if (upsertError) {
      console.error("[Select Products] Upsert error:", upsertError);
      return NextResponse.json({ error: "Failed to save products" }, { status: 500 });
    }

    for (const row of upserted || []) {
      idMap[row.shopify_product_id] = row.id;
    }
  }

  // Remove any previously-imported Shopify products that weren't selected this
  // time (supports back-navigation in onboarding). Preserves manual products.
  const { data: existing } = await supabase
    .from("products")
    .select("shopify_product_id")
    .eq("user_id", user.id)
    .not("shopify_product_id", "like", "manual-%");

  const toDelete = (existing || [])
    .map((p) => p.shopify_product_id)
    .filter((id) => !selectedIds.includes(id));

  if (toDelete.length > 0) {
    await supabase
      .from("products")
      .delete()
      .eq("user_id", user.id)
      .in("shopify_product_id", toDelete);
  }

  // Per-product basket AOV — auto-populates products.aov_cents from real
  // Shopify basket totals (full order total whenever this product converts).
  // Runs after the product upsert because syncProductBasketAovs needs the
  // product rows to exist before it can update them.
  //
  // Best-effort: a failure here doesn't unwind the product save. The
  // platform stale-load (/api/shopify/sync, runs every 24h) will catch up
  // on the next session. We surface a non-fatal warning and continue.
  //
  // Sync is fire-and-await intentionally — the user is about to land on
  // the next onboarding step where AOV-driven UI may matter (intake,
  // strategist's pricing card). Adding ~5s here is preferable to a
  // post-load flicker. If users complain about onboarding latency we can
  // move this to a background job later.
  if (products.length > 0) {
    try {
      const { data: integration } = await supabase
        .from("user_integrations")
        .select("access_token, metadata")
        .eq("user_id", user.id)
        .eq("platform", "shopify")
        .eq("is_active", true)
        .maybeSingle();
      const shop = integration?.metadata?.shop_domain;
      // Gateway, not the row — a client-credentials token expires in 24h.
      const { token } = shop
        ? await getValidToken(supabase, user.id, "shopify")
        : { token: null };
      if (shop && token) {
        const { paidOrders } = await fetchOrdersWithLineItems(shop, token);
        const result = await syncProductBasketAovs({
          supabase, userId: user.id, paidOrders,
        });
        console.log("[select-products] basket-AOV synced", result);
      }
    } catch (err) {
      // Don't bubble — products inserted, AOV will populate on next sync.
      console.warn("[select-products] basket-AOV sync failed (non-fatal):", err.message);
    }
  }

  return NextResponse.json({ success: true, count: products.length, idMap });
}
