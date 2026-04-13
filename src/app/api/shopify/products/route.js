/**
 * /api/shopify/products
 * GET    — list products (DB, or ?refresh=true for fresh Shopify API data)
 * POST   — create a manual product
 * PATCH  — update product fields (title, price, margin)
 * DELETE — remove a product (does NOT touch assets)
 */

import { getAuthUser } from "@/lib/utils/withAuth";
import { getIntegration } from "@/lib/utils/getIntegration";
import { fetchProducts as fetchShopifyProducts } from "@/services/shopify/products";

function parseCents(value) {
  if (value == null) return null;
  const num = parseFloat(value);
  return isNaN(num) ? null : Math.round(num * 100);
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const refresh = searchParams.get("refresh") === "true";
  const all = searchParams.get("all") === "true";
  const checkTable = searchParams.get("check") || "assets"; // "assets" or "products"

  // Refresh path — needs Shopify credentials
  if (refresh) {
    const { user, integration, error: intError, supabase, status } = await getIntegration("shopify");
    if (intError) return Response.json({ error: intError }, { status });

    const shop = integration.metadata?.shop_domain;
    const token = integration.access_token;
    if (!shop || !token) return Response.json({ error: "Invalid Shopify credentials" }, { status: 400 });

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
          product_url: p.handle ? `https://${shop}/products/${p.handle}` : null,
          price_cents: parseCents(p.variants?.[0]?.price),
          already_imported: importedIds.has(p.id),
        })),
      });
    } catch (err) {
      console.error("[Products] Refresh error:", err.message);
      return Response.json({ error: "Failed to fetch from Shopify" }, { status: 500 });
    }
  }

  // Default — read from DB (no Shopify required)
  const { user, error, supabase } = await getAuthUser();
  if (error) return Response.json({ error }, { status: 401 });

  let query = supabase
    .from("products")
    .select("id, shopify_product_id, title, product_url, price_cents, margin_percent, product_type")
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
      const withUrls = await Promise.all(
        linkedAssets.map(async (a) => {
          const { data } = await supabase.storage.from("assets").createSignedUrl(a.storage_path, 31536000);
          return { id: a.id, product_id: a.product_id, url: data?.signedUrl || null, name: a.file_name };
        })
      );
      for (const a of withUrls) {
        if (!assetsByProduct[a.product_id]) assetsByProduct[a.product_id] = [];
        assetsByProduct[a.product_id].push({ id: a.id, url: a.url, name: a.name });
      }
    }
  }

  const result = (products || []).map((p) => ({
    id: p.shopify_product_id,
    dbId: p.id,
    title: p.title,
    product_url: p.product_url,
    price_cents: p.price_cents,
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

  const { title, price_cents, margin_percent } = await request.json();

  const { data, error: insertError } = await supabase
    .from("products")
    .insert({
      user_id: user.id,
      shopify_product_id: `manual-${Date.now()}`,
      title: title || "Untitled product",
      price_cents: price_cents || 0,
      margin_percent: margin_percent || 0,
      selected_for_import: true,
    })
    .select("id, shopify_product_id, title, price_cents, margin_percent")
    .single();

  if (insertError) {
    console.error("[Products] Insert error:", insertError);
    return Response.json({ error: "Failed to create product" }, { status: 500 });
  }

  return Response.json({ product: { id: data.shopify_product_id, dbId: data.id, title: data.title, price_cents: data.price_cents, margin_percent: data.margin_percent } });
}

/**
 * PATCH — update product fields
 */
export async function PATCH(request) {
  const { user, error, supabase } = await getAuthUser();
  if (error) return Response.json({ error }, { status: 401 });

  const { productId, title, price_cents, margin_percent, product_url, product_type, set_default_asset_id, link_asset_ids, unlink_asset_ids } = await request.json();
  if (!productId) return Response.json({ error: "productId required" }, { status: 400 });

  const { data: prod } = await supabase
    .from("products")
    .select("id")
    .eq("user_id", user.id)
    .eq("shopify_product_id", productId)
    .single();

  if (!prod) return Response.json({ error: "Product not found" }, { status: 404 });

  // Set default image: target asset gets sort_order=0, others bump to 1+
  if (set_default_asset_id) {
    const { data: siblings } = await supabase
      .from("assets")
      .select("id")
      .eq("product_id", prod.id)
      .eq("user_id", user.id)
      .neq("id", set_default_asset_id)
      .order("sort_order", { ascending: true });

    await supabase.from("assets").update({ sort_order: 0 }).eq("id", set_default_asset_id).eq("user_id", user.id);
    if (siblings?.length) {
      await Promise.all(siblings.map((s, i) =>
        supabase.from("assets").update({ sort_order: i + 1 }).eq("id", s.id)
      ));
    }
  }

  const updates = {};
  if (title !== undefined) updates.title = title;
  if (price_cents !== undefined) updates.price_cents = price_cents;
  if (margin_percent !== undefined) updates.margin_percent = margin_percent;
  if (product_url !== undefined) updates.product_url = product_url;
  if (product_type !== undefined) updates.product_type = product_type;

  if (Object.keys(updates).length > 0) {
    const { error: updateError } = await supabase
      .from("products")
      .update(updates)
      .eq("id", prod.id);

    if (updateError) {
      console.error("[Products] Update error:", updateError);
      return Response.json({ error: "Failed to update product" }, { status: 500 });
    }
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

  // Unlink assets from this product
  if (unlink_asset_ids?.length) {
    const { error: unlinkError } = await supabase
      .from("assets")
      .update({ product_id: null })
      .eq("user_id", user.id)
      .eq("product_id", prod.id)
      .in("id", unlink_asset_ids);

    if (unlinkError) console.error("[Products] Unlink assets error:", unlinkError);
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
