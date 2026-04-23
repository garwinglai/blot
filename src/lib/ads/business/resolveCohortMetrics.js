/**
 * resolveCohortMetrics — orchestrator that fetches Shopify data and runs
 * computeProductCohortMetrics to produce the cohort block plan_data needs.
 *
 * Separated from prefillPlanFields so the fetch is explicit, side-effecting,
 * and mockable — prefillPlanFields stays pure (takes already-resolved cohort
 * metrics via options), while callers that need real data can invoke this
 * helper first.
 *
 * Returns null when cohort metrics can't be computed (no Shopify, no product
 * selection, fetch failure). prefillPlanFields + Phase 4 builders degrade
 * gracefully to prospecting-only plans when cohort is null.
 */

import { fetchAllCustomers, ShopifyScopeMissingError, ShopifyProtectedDataError } from "@/services/shopify/customers";
import { fetchAllOrders } from "@/services/shopify/orders";
import { computeProductCohortMetrics } from "./computeProductCohortMetrics";
import { logEvent } from "@/lib/utils/eventLog";

/**
 * @typedef {Object} ResolveCohortMetricsInput
 * @property {string} productId — Shopify GID or numeric product ID
 * @property {string} shopDomain — "store.myshopify.com"
 * @property {string} shopifyAccessToken
 * @property {string} userId — for event log scoping
 */

/**
 * @param {ResolveCohortMetricsInput} input
 * @returns {Promise<null | { size, repeat_rate, avg_ltv_cents, match_count: null }>}
 */
export async function resolveCohortMetrics({
  productId,
  shopDomain,
  shopifyAccessToken,
  userId,
}) {
  if (!productId || !shopDomain || !shopifyAccessToken) return null;

  try {
    // Customers first — Phase 1 enriches these with total_spent + orders_count.
    const { customers } = await fetchAllCustomers(shopDomain, shopifyAccessToken, userId);
    if (!customers.length) return null;

    // Orders with line_items — scoped to product-cohort filtering.
    const orders = await fetchAllOrders(shopDomain, shopifyAccessToken, { userId });
    if (!orders.length) return null;

    // Adapt Shopify customer shape into computeProductCohortMetrics's
    // expected input: { id, email, total_spent_cents, orders_count }.
    // The customers array already carries ltv_cents + orders_count from
    // Phase 1; we just normalize field names here.
    const customersForCohort = customers.map((c) => ({
      id: c.id,
      email: c.email,
      total_spent_cents: c.ltv_cents || 0,
      orders_count: c.orders_count || 0,
    }));

    const metrics = computeProductCohortMetrics(productId, orders, customersForCohort);
    if (metrics.cohort_size === 0) return null;

    return {
      size: metrics.cohort_size,
      // Account-wide (strategy math): "did they come back for anything?"
      repeat_rate: metrics.cohort_repeat_rate,
      // Account-wide (strategy math): Value-Based LAL seed value.
      avg_ltv_cents: metrics.cohort_avg_ltv_cents,
      // Product-scoped (plan brief display only — don't use for strategy gates).
      product_repeat_rate: metrics.cohort_product_repeat_rate,
      product_aov_cents: metrics.cohort_product_aov_cents,
      product_repeat_interval_days: metrics.cohort_product_repeat_interval_days,
      match_count: null, // Meta's async approximate_count — not available at plan-draft time
    };
  } catch (err) {
    if (err instanceof ShopifyProtectedDataError || err instanceof ShopifyScopeMissingError) {
      await logEvent({
        level: "warn",
        source: "resolve-cohort-metrics",
        eventType: "cohort.shopify_blocked",
        message: `Cohort metrics skipped — ${err.name}`,
        context: { productId, shop: shopDomain },
        userId,
      });
      return null;
    }
    await logEvent({
      level: "error",
      source: "resolve-cohort-metrics",
      eventType: "cohort.unexpected_error",
      message: "Cohort metrics computation failed",
      context: { productId, err: err?.message },
      userId,
    });
    return null;
  }
}
