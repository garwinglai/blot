/**
 * /api/shopify/products
 * GET    — list products (DB, or ?refresh=true for fresh Shopify API data)
 * POST   — create a manual product
 * PATCH  — update product fields (title, price, margin)
 * DELETE — remove a product (does NOT touch assets)
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { getIntegration } from "@/lib/utils/getIntegration";
import { markIntegrationNeedsReconnect } from "@/services/integrations";
import { fetchProducts as fetchShopifyProducts } from "@/services/shopify/products";
import { deriveThumbPath } from "@/services/assets/thumbnails";
import { VALID_PRODUCT_TYPES } from "@/constants/productTypes";

/** Positive cents. Pure. */
const positiveCents = (v) => Number.isFinite(v) && v > 0;
// The share of leads or signups that pay, a percent above 0 and at most 100 (products.close_rate_pct).
const validRate = (v) => Number.isFinite(v) && v > 0 && v <= 100;

function parseCents(value) {
  if (value == null) return null;
  const num = parseFloat(value);
  return isNaN(num) ? null : Math.round(num * 100);
}

/**
 * Drop products + cohort sections from strategist_cache on every conversation
 * the user owns. Mirrors the bust the strategist intake-submit handler does
 * after product_pricing writes — needed here too because the regular product
 * panel can edit price/AOV/margin without going through that flow.
 *
 * Cohort is invalidated alongside products because cohort math reads product
 * economics. Fire-and-forget; failure here just leaves a stale cache that
 * expires at the natural TTL.
 */
async function bustStrategistProductCache(supabase, userId) {
  const { data: convs } = await supabase
    .from("conversations")
    .select("id, metadata")
    .eq("user_id", userId)
    .not("metadata->strategist_cache", "is", null);
  if (!convs?.length) return;
  for (const c of convs) {
    const cache = { ...((c.metadata && c.metadata.strategist_cache) || {}) };
    let dirty = false;
    for (const key of ["products", "cohort"]) {
      if (key in cache) { delete cache[key]; dirty = true; }
    }
    if (!dirty) continue;
    await supabase
      .from("conversations")
      .update({ metadata: { ...c.metadata, strategist_cache: cache } })
      .eq("id", c.id)
      .eq("user_id", userId);
  }
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const refresh = searchParams.get("refresh") === "true";
  const all = searchParams.get("all") === "true";
  const checkTable = searchParams.get("check") || "assets"; // "assets" or "products"

  // Refresh path — needs Shopify credentials
  if (refresh) {
    const { user, integration, error: intError, supabase, status } = await getIntegration("shopify");
    if (intError) return Response.json({ error: "not_connected" }, { status: status || 400 });

    const shop = integration.metadata?.shop_domain;
    const token = integration.access_token;
    if (!shop || !token) return Response.json({ error: "not_connected" }, { status: 400 });

    try {
      const { products: fresh } = await fetchShopifyProducts(shop, token, 50);

      // Check which products are already imported — in assets or products table
      let importedIds = new Set();
      if (checkTable === "products") {
        const freshIds = fresh.map((p) => p.id);
        const { data: existing } = await supabase.from("products").select("shopify_product_id").eq("user_id", user.id).in("shopify_product_id", freshIds);
        importedIds = new Set((existing || []).map((p) => p.shopify_product_id));
      } else {
        const freshUrls = fresh.map((p) => p.image).filter(Boolean);
        if (freshUrls.length > 0) {
          const { data: existing } = await supabase.from("assets").select("source_url").eq("user_id", user.id).in("source_url", freshUrls);
          importedIds = new Set();
          const importedUrls = new Set((existing || []).map((a) => a.source_url));
          fresh.forEach((p) => { if (importedUrls.has(p.image)) importedIds.add(p.id); });
        }
      }

      return Response.json({
        products: fresh.filter((p) => p.image).map((p) => ({
          id: p.id, title: p.title, image_url: p.image,
          description: p.description || null,
          product_url: p.handle ? `https://${shop}/products/${p.handle}` : null,
          price_cents: parseCents(p.variants?.[0]?.price),
          already_imported: importedIds.has(p.id),
        })),
      });
    } catch (err) {
      // Shopify tokens don't expire — a 401 means the merchant revoked/uninstalled.
      // Flag the row (lights up Settings) and tell the client to reconnect.
      if (err.code === 401) {
        await markIntegrationNeedsReconnect(supabase, integration);
        return Response.json({ error: "needs_reconnect", shop }, { status: 401 });
      }
      console.error("[Products] Refresh error:", err.message);
      return Response.json({ error: "shopify_api_error" }, { status: 500 });
    }
  }

  // Default — read from DB (no Shopify required)
  const { user, error, supabase } = await getAuthUser();
  if (error) return Response.json({ error }, { status: 401 });

  let query = supabase
    .from("products")
    .select("id, shopify_product_id, title, description, product_url, price_cents, aov_cents, customer_value_cents, close_rate_pct, margin_percent, product_type, review_summary")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);

  if (!all) {
    query = query.eq("selected_for_import", true);
  }

  const { data: products, error: prodError } = await query;
  if (prodError) {
    console.error("[Products] Query error:", prodError);
    return Response.json({ error: "Failed to fetch products" }, { status: 500 });
  }

  // Fetch linked assets for these products
  const productDbIds = (products || []).map((p) => p.id);
  let assetsByProduct = {};

  if (productDbIds.length > 0) {
    const { data: linkedAssets } = await supabase
      .from("assets")
      .select("id, product_id, file_name, storage_path, sort_order")
      .eq("user_id", user.id)
      .in("product_id", productDbIds)
      .order("sort_order", { ascending: true });

    if (linkedAssets?.length) {
      // Batch-sign full images + thumbnails in two storage calls (not one per image).
      const fullPaths = [...new Set(linkedAssets.map((a) => a.storage_path).filter(Boolean))];
      const thumbPaths = [...new Set(linkedAssets.map((a) => deriveThumbPath(a.storage_path)).filter(Boolean))];
      const [fullSigned, thumbSigned] = await Promise.all([
        fullPaths.length ? supabase.storage.from("assets").createSignedUrls(fullPaths, 31536000) : { data: [] },
        thumbPaths.length ? supabase.storage.from("assets").createSignedUrls(thumbPaths, 31536000) : { data: [] },
      ]);
      const fullMap = new Map((fullSigned.data || []).map((r) => [r.path, r.signedUrl]));
      const thumbMap = new Map((thumbSigned.data || []).filter((r) => r.signedUrl).map((r) => [r.path, r.signedUrl]));

      for (const a of linkedAssets) {
        const url = fullMap.get(a.storage_path) || null;
        const thumbUrl = thumbMap.get(deriveThumbPath(a.storage_path)) || url;
        if (!assetsByProduct[a.product_id]) assetsByProduct[a.product_id] = [];
        assetsByProduct[a.product_id].push({ id: a.id, url, thumb_url: thumbUrl, name: a.file_name });
      }
    }
  }

  const result = (products || []).map((p) => ({
    id: p.shopify_product_id,
    dbId: p.id,
    title: p.title,
    description: p.description || null,
    product_url: p.product_url,
    price_cents: p.price_cents,
    aov_cents: p.aov_cents,
    customer_value_cents: p.customer_value_cents ?? null,
    close_rate_pct: p.close_rate_pct != null ? Number(p.close_rate_pct) : null,
    margin_percent: p.margin_percent,
    product_type: p.product_type || null,
    images: assetsByProduct[p.id] || [],
  }));

  return Response.json({ products: result });
}

/**
 * POST — create a manual product
 */
export async function POST(request) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return Response.json({ error }, { status: 401 });

  const { title, price_cents, margin_percent, aov_cents, customer_value_cents, close_rate_pct, product_url, product_type, description, link_asset_ids } = await request.json();

  const row = {
    user_id: user.id,
    shopify_product_id: `manual-${Date.now()}`,
    title: title || "Untitled product",
    price_cents: price_cents || 0,
    margin_percent: margin_percent || 0,
    selected_for_import: true,
  };
  if (aov_cents != null && Number.isFinite(aov_cents) && aov_cents > 0) row.aov_cents = aov_cents;
  if (positiveCents(customer_value_cents)) row.customer_value_cents = Math.round(customer_value_cents);
  if (validRate(close_rate_pct)) row.close_rate_pct = close_rate_pct;
  if (product_url) row.product_url = product_url;
  if (product_type && VALID_PRODUCT_TYPES.has(product_type)) row.product_type = product_type;
  if (typeof description === "string" && description.trim()) row.description = description.trim();

  const { data, error: insertError } = await supabase
    .from("products")
    .insert(row)
    .select("id, shopify_product_id, title, price_cents, margin_percent, aov_cents, customer_value_cents, close_rate_pct, product_url, product_type, description")
    .single();

  if (insertError) {
    console.error("[Products] Insert error:", insertError);
    return Response.json({ error: "Failed to create product" }, { status: 500 });
  }

  // Images chosen in the add-product modal. They can only be linked once the
  // row exists, so it happens here rather than as a follow-up PATCH from the
  // client (which would leave an image-less product behind on a failure).
  if (Array.isArray(link_asset_ids) && link_asset_ids.length > 0) {
    const { error: linkError } = await supabase
      .from("assets")
      .update({ product_id: data.id })
      .eq("user_id", user.id)
      .in("id", link_asset_ids);

    if (linkError) console.error("[Products] Link assets on create error:", linkError);
  }

  return Response.json({
    product: {
      id: data.shopify_product_id,
      dbId: data.id,
      title: data.title,
      price_cents: data.price_cents,
      margin_percent: data.margin_percent,
      aov_cents: data.aov_cents,
      customer_value_cents: data.customer_value_cents ?? null,
      close_rate_pct: data.close_rate_pct != null ? Number(data.close_rate_pct) : null,
      product_url: data.product_url,
      product_type: data.product_type,
      description: data.description,
    },
  });
}

/**
 * PATCH — update product fields
 */
export async function PATCH(request) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return Response.json({ error }, { status: 401 });

  const { productId, title, price_cents, aov_cents, customer_value_cents, close_rate_pct, margin_percent, product_url, product_type, description, link_asset_ids, unlink_asset_ids } = await request.json();
  // ⚠️ A TYPE MUST BE ONE WE KNOW (2026-11-03): PATCH wrote any string, and the type now decides which
  // value the money math reads (resolveRevenuePerOrder). A value must be positive cents, or cleared.
  if (product_type !== undefined && product_type !== null && !VALID_PRODUCT_TYPES.has(product_type)) {
    return Response.json({ error: "Unknown product type" }, { status: 400 });
  }
  if (customer_value_cents !== undefined && customer_value_cents !== null && !positiveCents(customer_value_cents)) {
    return Response.json({ error: "Value per customer must be a positive amount" }, { status: 400 });
  }
  if (close_rate_pct !== undefined && close_rate_pct !== null && !validRate(close_rate_pct)) {
    return Response.json({ error: "Close rate must be a percent above 0 and up to 100" }, { status: 400 });
  }
  if (!productId) return Response.json({ error: "productId required" }, { status: 400 });

  const { data: prod } = await supabase
    .from("products")
    .select("id")
    .eq("user_id", user.id)
    .eq("shopify_product_id", productId)
    .single();

  if (!prod) return Response.json({ error: "Product not found" }, { status: 404 });

  const updates = {};
  if (title !== undefined) updates.title = title;
  if (price_cents !== undefined) updates.price_cents = price_cents;
  if (aov_cents !== undefined) updates.aov_cents = aov_cents;
  if (customer_value_cents !== undefined) updates.customer_value_cents = customer_value_cents === null ? null : Math.round(customer_value_cents);
  if (close_rate_pct !== undefined) updates.close_rate_pct = close_rate_pct;
  if (margin_percent !== undefined) updates.margin_percent = margin_percent;
  if (product_url !== undefined) updates.product_url = product_url;
  if (product_type !== undefined) updates.product_type = product_type;
  if (description !== undefined) updates.description = typeof description === "string" && description.trim() ? description.trim() : null;

  if (Object.keys(updates).length > 0) {
    const { error: updateError } = await supabase
      .from("products")
      .update(updates)
      .eq("id", prod.id);

    if (updateError) {
      console.error("[Products] Update error:", updateError);
      return Response.json({ error: "Failed to update product" }, { status: 500 });
    }

    // Bust strategist context cache for any conversation owned by this user
    // when product economics changed. Without this, the strategist's 1h TTL
    // can keep serving pre-edit values. Fire-and-forget.
    if (["price_cents", "aov_cents", "customer_value_cents", "close_rate_pct", "margin_percent", "product_type"].some((k) => k in updates)) {
      bustStrategistProductCache(supabase, user.id).catch((e) =>
        console.warn("[Products] cache bust failed:", e.message)
      );
    }
  }

  // ⚠️ Unlink runs first, and the order is the whole point. A product holds one
  // image, so changing it sends the old ids to unlink and the new one to link in
  // the same call. Linked-then-unlinked, a caller that passed the same id in
  // both lists would null out the image it had just chosen.
  if (unlink_asset_ids?.length) {
    const { error: unlinkError } = await supabase
      .from("assets")
      .update({ product_id: null })
      .eq("user_id", user.id)
      .eq("product_id", prod.id)
      .in("id", unlink_asset_ids);

    if (unlinkError) console.error("[Products] Unlink assets error:", unlinkError);
  }

  // Link assets to this product
  if (link_asset_ids?.length) {
    const { error: linkError } = await supabase
      .from("assets")
      .update({ product_id: prod.id })
      .eq("user_id", user.id)
      .in("id", link_asset_ids);

    if (linkError) console.error("[Products] Link assets error:", linkError);
  }

  return Response.json({ success: true });
}

/**
 * DELETE — remove a product (does NOT touch assets)
 */
export async function DELETE(request) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return Response.json({ error }, { status: 401 });

  const { productId } = await request.json();
  if (!productId) return Response.json({ error: "productId required" }, { status: 400 });

  const { error: delError } = await supabase
    .from("products")
    .delete()
    .eq("user_id", user.id)
    .eq("shopify_product_id", productId);

  if (delError) {
    console.error("[Products] Delete error:", delError);
    return Response.json({ error: "Failed to delete product" }, { status: 500 });
  }

  return Response.json({ success: true });
}
