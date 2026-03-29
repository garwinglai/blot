/**
 * POST /api/shopify/import-images
 * Import selected Shopify product images into the user's assets.
 */

import { getIntegration } from "@/lib/utils/getIntegration";
import { saveImageToAssets } from "@/services/assets";

export async function POST(request) {
  const { user, error: intError, supabase, status } = await getIntegration("shopify");

  if (intError) {
    return Response.json({ error: intError }, { status });
  }

  const body = await request.json().catch(() => ({}));
  const { productIds } = body;

  if (!Array.isArray(productIds) || productIds.length === 0 || productIds.length > 50) {
    return Response.json({ error: "productIds must be an array of 1-50 items" }, { status: 400 });
  }

  // Fetch selected products (scoped to user)
  const { data: products, error: fetchError } = await supabase
    .from("shopify_products")
    .select("shopify_product_id, title, image_url, price_cents")
    .eq("user_id", user.id)
    .in("shopify_product_id", productIds)
    .not("image_url", "is", null);

  if (fetchError) {
    return Response.json({ error: "Failed to fetch products" }, { status: 500 });
  }

  // Import in batches of 3 to avoid overwhelming external image servers
  let imported = 0;
  let failed = 0;

  for (let i = 0; i < products.length; i += 3) {
    const batch = products.slice(i, i + 3);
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
          priceCents: p.price_cents,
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
