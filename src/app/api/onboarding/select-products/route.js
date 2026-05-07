import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

const MAX_PRODUCTS = 20;

function parseCents(value) {
  if (value == null) return null;
  const num = parseFloat(value);
  return isNaN(num) ? null : Math.round(num * 100);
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
      status: p.status,
      // Shopify's productType is free-text (e.g. "Snowboards", "Apparel") and
      // doesn't map to our enum (physical_product / digital_product / service /
      // subscription) — leave null on import so the user picks explicitly via
      // the intake or Assets panel. See src/constants/productTypes.js.
      product_type: null,
      product_url: p.product_url || null,
      price_cents: parseCents(p.variants?.[0]?.price),
      cost_cents: parseCents(p.variants?.[0]?.costPerItem),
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

  return NextResponse.json({ success: true, count: products.length, idMap });
}
