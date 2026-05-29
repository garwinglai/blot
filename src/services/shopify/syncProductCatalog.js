/**
 * syncProductCatalog — backfill the merchant-authored description on
 * already-imported product rows.
 *
 * The heavy Shopify sync (syncShopifyData) pulls traffic + orders but never
 * re-reads the product catalog, so description never populated for products
 * imported before description capture existed. This helper fills that gap.
 *
 * Self-limiting: it first checks whether any imported product is missing a
 * description and returns early (no Shopify call) when they're all grounded.
 * That keeps it off the hot path once backfill is done — it only pays the
 * GraphQL cost while there's actually work to do. It only fills rows that are
 * currently empty, so it never clobbers a manually-edited description, and it
 * only UPDATEs existing rows (never inserts), so unselected products stay out.
 *
 * Best-effort by design: callers wrap it and swallow failures.
 */

import { fetchProducts } from "@/services/shopify/products";

export async function syncProductCatalog(supabase, userId, shop, token) {
  if (!supabase || !userId || !shop || !token) return { updated: 0 };

  const { data: existing } = await supabase
    .from("products")
    .select("id, shopify_product_id, description")
    .eq("user_id", userId)
    .not("shopify_product_id", "like", "manual-%");

  const rows = existing || [];
  const needsBackfill = rows.some((r) => !r.description || !r.description.trim());
  if (!needsBackfill) return { updated: 0, skipped: "all_grounded" };

  const { products } = await fetchProducts(shop, token, 50);
  const freshById = new Map();
  for (const p of products || []) {
    if (p?.id && typeof p.description === "string" && p.description.trim()) {
      freshById.set(p.id, p.description.trim());
    }
  }
  if (freshById.size === 0) return { updated: 0 };

  let updated = 0;
  for (const row of rows) {
    if (row.description && row.description.trim()) continue; // don't clobber
    const fresh = freshById.get(row.shopify_product_id);
    if (fresh) {
      const { error } = await supabase
        .from("products")
        .update({ description: fresh })
        .eq("id", row.id);
      if (!error) updated++;
    }
  }
  return { updated };
}
