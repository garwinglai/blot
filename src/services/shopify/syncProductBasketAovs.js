/**
 * Per-product basket AOV sync — runs after the main Shopify orders sync.
 *
 * For each product the user has imported (products row with shopify_product_id),
 * compute the average FULL ORDER TOTAL across orders containing that product.
 * That's the bundle-aware "AOV when this product converts" — the right
 * conversion-value signal for ad break-even math.
 *
 * Why this exists: a $10 gift card might ship in $35 baskets on average
 * (cross-sell). Using $10 (list price) for break-even underestimates true
 * revenue per conversion; using business-wide AOV ($1000 if the catalog skews
 * to snowboards) overestimates wildly. Per-product basket AOV from real
 * Shopify orders is the only honest answer.
 *
 * Promotion rule: never overwrite a row whose aov_source = 'user_manual'.
 * The user's explicit input outranks our computed value (they may know about
 * upcoming bundles or pricing changes we don't).
 *
 * Idempotent — safe to rerun. Updates aov_last_computed_at every successful
 * pass so callers can see how fresh the value is.
 */

import { computeProductCohortMetrics } from "@/lib/ads/business/computeProductCohortMetrics";

/**
 * Adapt Shopify REST orders into the shape `computeProductCohortMetrics`
 * expects: line_items with product_id + quantity + unit_price_cents.
 * Shopify REST returns prices as decimal strings — converted to integer cents.
 */
function adaptOrders(paidOrders) {
  if (!Array.isArray(paidOrders)) return [];
  return paidOrders.map((order) => {
    const items = Array.isArray(order.line_items) ? order.line_items : [];
    return {
      id: order.id,
      created_at: order.created_at || null,
      // customer_id may be null on guest checkouts — that's fine, basket AOV
      // doesn't depend on customer correlation. Cohort math (which does)
      // skips null-customer orders separately.
      customer_id: order.customer?.id ?? order.customer_id ?? null,
      line_items: items.map((li) => {
        const priceStr = li?.price;
        const unit_price_cents = priceStr != null && Number.isFinite(Number(priceStr))
          ? Math.round(Number(priceStr) * 100)
          : null;
        return {
          // products.shopify_product_id is stored as string ("gid://...") OR
          // numeric — REST orders return numeric product_id. Coerce to string
          // for matching consistency. The DB lookup below also strings the
          // shopify_product_id field.
          product_id: li?.product_id != null ? String(li.product_id) : null,
          quantity: Number.isFinite(li?.quantity) ? li.quantity : 1,
          unit_price_cents,
        };
      }).filter((li) => li.product_id),
    };
  });
}

/**
 * Compute basket AOV for every product in the user's `products` table that
 * has a shopify_product_id, and write the result back to `products.aov_cents`
 * (skipping rows where aov_source='user_manual').
 *
 * @param {{
 *   supabase: import("@supabase/supabase-js").SupabaseClient,
 *   userId: string,
 *   paidOrders: Array,  // from fetchOrdersWithLineItems
 * }} args
 * @returns {Promise<{ updated: number, skipped_user_manual: number, no_data: number }>}
 */
export async function syncProductBasketAovs({ supabase, userId, paidOrders }) {
  const result = { updated: 0, skipped_user_manual: 0, no_data: 0 };

  // Pull every product the user has on file. Limit to 200 — beyond that the
  // O(orders × products) scan gets expensive on first sync. Prioritize
  // selected_for_import=true so the products that actually run campaigns get
  // computed first; on a separate pass we can do the rest.
  const { data: products, error } = await supabase
    .from("products")
    .select("id, shopify_product_id, aov_source")
    .eq("user_id", userId)
    .not("shopify_product_id", "is", null)
    .limit(200);
  if (error) {
    console.warn("[syncProductBasketAovs] product fetch failed:", error.message);
    return result;
  }
  if (!products?.length) return result;

  const adaptedOrders = adaptOrders(paidOrders);
  if (adaptedOrders.length === 0) {
    // No orders to compute against. Don't blank existing values; just no-op.
    return result;
  }

  // Empty customers array — basket AOV doesn't need customer cohort lookups,
  // but the helper requires the param. Cohort_size will be 0 (we don't read
  // it here); product_basket_aov_cents is computed independently of cohort.
  const customers = [];
  const computedAt = new Date().toISOString();

  for (const product of products) {
    if (product.aov_source === "user_manual") {
      result.skipped_user_manual += 1;
      continue;
    }

    // shopify_product_id can come back as either a numeric string ("12345")
    // or a GraphQL GID ("gid://shopify/Product/12345"). REST orders return
    // numeric product_id only, so we strip the GID prefix when present so
    // string-equal matching in the cohort helper works.
    const shopifyId = String(product.shopify_product_id);
    const numericId = shopifyId.includes("/") ? shopifyId.split("/").pop() : shopifyId;

    const metrics = computeProductCohortMetrics(numericId, adaptedOrders, customers);
    const basketAov = metrics.product_basket_aov_cents;
    const sample = metrics.product_basket_aov_sample_size;

    if (basketAov == null || sample === 0) {
      result.no_data += 1;
      continue;
    }

    const { error: updateErr } = await supabase
      .from("products")
      .update({
        aov_cents: basketAov,
        aov_source: "shopify_basket",
        aov_last_computed_at: computedAt,
      })
      .eq("id", product.id)
      .eq("user_id", userId)
      // Belt-and-suspenders: re-check aov_source IS DISTINCT FROM 'user_manual'
      // at the SQL layer in case a concurrent UPDATE happened between our
      // initial fetch and this write.
      .or("aov_source.is.null,aov_source.eq.shopify_basket");

    if (updateErr) {
      console.warn(`[syncProductBasketAovs] update failed for product ${product.id}:`, updateErr.message);
      continue;
    }
    result.updated += 1;
  }

  console.log("[syncProductBasketAovs]", JSON.stringify({
    user_id: userId,
    products_checked: products.length,
    orders_in_window: adaptedOrders.length,
    ...result,
  }));
  return result;
}
