/**
 * Persist per-product sales data to shopify_products + analytics_snapshots.
 * Called by the daily sync and onboarding hydration.
 */

/**
 * Convert REST API numeric product ID to GraphQL GID format.
 * REST returns "12345", DB stores "gid://shopify/Product/12345".
 */
function toGlobalId(numericId) {
  const id = String(numericId);
  return id.startsWith("gid://") ? id : `gid://shopify/Product/${id}`;
}

/**
 * Save per-product sales data.
 * Updates shopify_products with latest counts and saves a time-series snapshot.
 */
export async function saveProductSales(supabase, userId, productSales) {
  if (!productSales?.length) return;

  const now = new Date().toISOString();
  await Promise.all(productSales.map((p) =>
    supabase
      .from("shopify_products")
      .update({
        units_sold_30d: p.unitsSold,
        revenue_30d_cents: Math.round(p.revenue * 100),
        last_sale_at: now,
      })
      .eq("user_id", userId)
      .eq("shopify_product_id", toGlobalId(p.productId))
  ));

  await supabase.from("analytics_snapshots").insert({
    user_id: userId,
    snapshot_type: "product_sales",
    data: { productSales },
  });
}
