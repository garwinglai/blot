/**
 * GET /api/shopify/products
 * Returns Shopify products with images for the current user.
 * Marks products already imported into assets.
 */

import { getIntegration } from "@/lib/utils/getIntegration";

export async function GET() {
  const { user, error: intError, supabase, status } = await getIntegration("shopify");

  if (intError) {
    return Response.json({ error: intError }, { status });
  }

  // Fetch top 50 products with images, ordered by revenue
  const { data: products, error: prodError } = await supabase
    .from("shopify_products")
    .select("shopify_product_id, title, image_url, price_cents")
    .eq("user_id", user.id)
    .not("image_url", "is", null)
    .order("revenue_30d_cents", { ascending: false, nullsFirst: false })
    .limit(50);

  if (prodError) {
    console.error("[Shopify Products] Query error:", prodError);
    return Response.json({ error: "Failed to fetch products" }, { status: 500 });
  }

  // Check which product images are already imported as assets
  const imageUrls = products.map((p) => p.image_url).filter(Boolean);
  let importedUrls = new Set();

  if (imageUrls.length > 0) {
    const { data: existing } = await supabase
      .from("assets")
      .select("source_url")
      .eq("user_id", user.id)
      .in("source_url", imageUrls);
    importedUrls = new Set((existing || []).map((a) => a.source_url));
  }

  const result = products.map((p) => ({
    id: p.shopify_product_id,
    title: p.title,
    image_url: p.image_url,
    price_cents: p.price_cents,
    already_imported: importedUrls.has(p.image_url),
  }));

  return Response.json({ products: result });
}
