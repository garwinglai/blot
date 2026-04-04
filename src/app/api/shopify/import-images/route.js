/**
 * POST /api/shopify/import-images
 * Import selected Shopify product images into the user's assets.
 * Accepts product data from client (products may not be in DB yet).
 * saveToProducts: true (default) — also upsert into products table.
 */

import { getIntegration } from "@/lib/utils/getIntegration";
import { saveImageToAssets } from "@/services/assets";

function parseCents(value) {
  if (value == null) return null;
  const num = parseFloat(value);
  return isNaN(num) ? null : Math.round(num * 100);
}

export async function POST(request) {
  const { user, error: intError, supabase, status } = await getIntegration("shopify");

  if (intError) {
    return Response.json({ error: intError }, { status });
  }

  const body = await request.json().catch(() => ({}));
  const { products, saveToProducts = true } = body;

  if (!Array.isArray(products) || products.length === 0 || products.length > 50) {
    return Response.json({ error: "products must be an array of 1-50 items" }, { status: 400 });
  }

  // Save selected products to products table
  if (saveToProducts) {
    const rows = products.map((p) => ({
      user_id: user.id,
      shopify_product_id: p.id,
      title: p.title,
      product_url: p.product_url || null,
      price_cents: typeof p.price_cents === "number" ? p.price_cents : parseCents(p.price_cents),
      selected_for_import: true,
      synced_at: new Date().toISOString(),
    }));
    await supabase.from("products").upsert(rows, { onConflict: "user_id,shopify_product_id" });
  }

  // Build shopify_product_id → DB UUID map for linking assets to products
  const withImages = products.filter((p) => p.image_url);
  const shopifyIds = withImages.map((p) => p.id);
  let dbIdMap = {};
  if (shopifyIds.length > 0) {
    const { data: dbProducts } = await supabase
      .from("products")
      .select("id, shopify_product_id")
      .eq("user_id", user.id)
      .in("shopify_product_id", shopifyIds);
    for (const dp of dbProducts || []) dbIdMap[dp.shopify_product_id] = dp.id;
  }

  // Import images to assets in batches of 3, linked to products
  let imported = 0;
  let failed = 0;

  for (let i = 0; i < withImages.length; i += 3) {
    const batch = withImages.slice(i, i + 3);
    const results = await Promise.allSettled(
      batch.map((p) => {
        const sanitizedTitle = (p.title || "Product")
          .replace(/[^a-zA-Z0-9\s-]/g, "")
          .replace(/\s+/g, "_")
          .slice(0, 40);
        return saveImageToAssets({
          imageUrl: p.image_url,
          fileName: `Product_${sanitizedTitle}`,
          userId: user.id,
          supabase,
          category: "product",
          description: p.title,
          sourceUrl: p.image_url,
          priceCents: typeof p.price_cents === "number" ? p.price_cents : parseCents(p.price_cents),
          productId: dbIdMap[p.id] || null,
          sortOrder: 0,
        });
      })
    );

    for (const r of results) {
      if (r.status === "fulfilled" && r.value.success) imported++;
      else failed++;
    }
  }

  return Response.json({ imported, failed });
}
