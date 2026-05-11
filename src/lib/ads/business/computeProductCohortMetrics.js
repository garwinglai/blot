/**
 * Product-cohort metrics — deterministic math for "customers who have bought
 * a specific product." Powers two things:
 *
 *   STRATEGY DECISIONS (account-wide inputs, by design):
 *     - Retention-ad-set eligibility: uses cohort_repeat_rate (account-wide)
 *     - Value-Based Lookalike seed value: uses cohort_avg_ltv_cents (account-wide)
 *
 *   PLAN BRIEF DISPLAY (product-scoped, for honest UI labeling):
 *     - cohort_product_repeat_rate: fraction that re-bought THIS product
 *     - cohort_product_aov_cents: average revenue per THIS-product order (cohort-only)
 *     - cohort_product_repeat_interval_days: median days between repeat purchases
 *
 * Why both scopes coexist:
 *   Strategy math wants the broadest signal ("did they come back at all?" /
 *   "how valuable are they overall?") because Meta's algorithm optimizes for
 *   customer value, not SKU fidelity. Plan-brief copy wants the narrowest
 *   signal ("did they come back for this?") so the user reads honest numbers.
 *
 * Field-by-field scope:
 *   cohort_size                       — product-specific (bought ≥1 time)
 *   cohort_repeat_rate                — account-wide (orders_count > 1)
 *   cohort_avg_ltv_cents              — account-wide (total_spent_cents)
 *   cohort_product_repeat_rate        — product-specific (this product ≥2×)
 *   cohort_product_aov_cents          — product-specific PRODUCT-LINE revenue
 *                                       (sum of THIS product's line items only)
 *   product_basket_aov_cents          — product-specific BASKET revenue (sum of
 *                                       FULL ORDER total when this product is in
 *                                       the cart) — bundle-aware, the right
 *                                       conversion-value signal for ad break-even.
 *                                       This is what gets written to products.aov_cents
 *                                       by the Shopify sync.
 *   product_basket_aov_sample_size    — count of orders contributing to basket AOV
 *   cohort_product_repeat_interval_days — product-specific (median days, repeaters only)
 *
 * Pure function. No I/O. No external calls.
 */

/**
 * @typedef {Object} OrderLineItem
 * @property {string|number} product_id
 * @property {number} [quantity]
 * @property {number|null} [unit_price_cents]
 * @property {string|null} [currency_code]
 */

/**
 * @typedef {Object} OrderInput
 * @property {string|number} id
 * @property {string|null} [created_at] — ISO timestamp; required for repeat-interval math
 * @property {string|number|null} customer_id
 * @property {OrderLineItem[]} line_items
 */

/**
 * @typedef {Object} CustomerInput
 * @property {string|number} id
 * @property {string} [email]
 * @property {number} total_spent_cents — integer cents, net of refunds
 * @property {number} orders_count — total count across the customer's history
 */

/**
 * @typedef {Object} CohortCustomer
 * @property {string|number} id
 * @property {string} [email]
 * @property {number} total_spent_cents
 * @property {number} orders_count
 */

/**
 * @typedef {Object} CohortMetrics
 * @property {number} cohort_size — count of unique customers who bought productId
 * @property {number} cohort_repeat_rate — ACCOUNT-WIDE: fraction of cohort with orders_count > 1
 * @property {number} cohort_avg_ltv_cents — ACCOUNT-WIDE: average total_spent_cents across cohort
 * @property {number} cohort_product_repeat_rate — PRODUCT-SCOPED: fraction of cohort who bought THIS product ≥2 times
 * @property {number|null} cohort_product_aov_cents — PRODUCT-SCOPED: avg revenue per cohort-order containing this product, counting THIS product's line items only. Null when no priced line items.
 * @property {number|null} product_basket_aov_cents — PRODUCT-SCOPED: avg FULL BASKET total across orders containing this product. Captures cross-sell. Null when no priced orders. This is the conversion-value signal for ad break-even math.
 * @property {number} product_basket_aov_sample_size — count of priced orders containing this product (sample size for product_basket_aov_cents).
 * @property {number|null} cohort_product_repeat_interval_days — PRODUCT-SCOPED: median days between consecutive repeat purchases of this product. Null when no repeaters or timestamps unavailable.
 * @property {CohortCustomer[]} cohort_customers — the cohort rows themselves
 */

/**
 * @param {string|number} productId
 * @param {OrderInput[]} orders
 * @param {CustomerInput[]} customers
 * @returns {CohortMetrics}
 */
export function computeProductCohortMetrics(productId, orders, customers) {
  // Degenerate inputs → empty cohort. All downstream decisions correctly
  // fall through to "no retention, no value-based LAL".
  if (productId == null || !Array.isArray(orders) || !Array.isArray(customers)) {
    return empty();
  }

  // 1. Index orders that contain this product (per customer), keeping line
  //    pricing + createdAt for product-scoped math below.
  const productOrdersByCustomer = new Map();
  for (const order of orders) {
    if (order?.customer_id == null) continue;
    const items = Array.isArray(order.line_items) ? order.line_items : [];
    const productLineItems = items.filter((li) => li?.product_id === productId);
    if (productLineItems.length === 0) continue;
    const bucket = productOrdersByCustomer.get(order.customer_id) || [];
    bucket.push({
      order_id: order.id,
      created_at: order.created_at || null,
      product_line_items: productLineItems,
    });
    productOrdersByCustomer.set(order.customer_id, bucket);
  }

  if (productOrdersByCustomer.size === 0) return empty();

  // 2. Look up the full customer records for the cohort.
  const cohort = [];
  for (const c of customers) {
    if (c?.id == null) continue;
    if (!productOrdersByCustomer.has(c.id)) continue;
    cohort.push({
      id: c.id,
      email: c.email,
      total_spent_cents: toInt(c.total_spent_cents),
      orders_count: toInt(c.orders_count),
    });
  }

  if (cohort.length === 0) return empty();

  // 3. Account-wide repeat rate — customers with orders_count > 1 / cohort size.
  //    Strategy input: "did they come back for anything?" (retention gate).
  const repeaters = cohort.filter((c) => c.orders_count > 1).length;
  const cohort_repeat_rate = repeaters / cohort.length;

  // 4. Account-wide avg LTV — total_spent across cohort members.
  //    Strategy input: Value-Based LAL seed value (Meta rewards total value).
  const sum = cohort.reduce((acc, c) => acc + c.total_spent_cents, 0);
  const cohort_avg_ltv_cents = Math.round(sum / cohort.length);

  // 5. Product-scoped repeat rate — cohort members whose product-only order
  //    count is ≥2. "Came back for THIS product."
  let productRepeaters = 0;
  for (const c of cohort) {
    const productOrderCount = (productOrdersByCustomer.get(c.id) || []).length;
    if (productOrderCount >= 2) productRepeaters += 1;
  }
  const cohort_product_repeat_rate = productRepeaters / cohort.length;

  // 6. Product-scoped AOV — average revenue per product-containing order
  //    across the cohort. Currency-mixed rows are dropped (can't average
  //    across currencies honestly); a majority-currency pass is a future
  //    refinement if stores run multi-currency heavily.
  let pricedOrderCount = 0;
  let pricedOrderTotalCents = 0;
  for (const [, productOrders] of productOrdersByCustomer) {
    for (const po of productOrders) {
      let orderProductTotal = 0;
      let anyPriced = false;
      for (const li of po.product_line_items) {
        if (li.unit_price_cents == null || !Number.isFinite(li.unit_price_cents)) continue;
        const qty = Number.isFinite(li.quantity) && li.quantity > 0 ? li.quantity : 1;
        orderProductTotal += li.unit_price_cents * qty;
        anyPriced = true;
      }
      if (anyPriced) {
        pricedOrderCount += 1;
        pricedOrderTotalCents += orderProductTotal;
      }
    }
  }
  const cohort_product_aov_cents = pricedOrderCount > 0
    ? Math.round(pricedOrderTotalCents / pricedOrderCount)
    : null;

  // 6b. Basket-level AOV when this product converts. For each order containing
  //     this product, sum the FULL ORDER TOTAL (every line item, not just this
  //     product's) and average across those orders. Captures bundle behavior:
  //     a $10 gift card that ships in $35 baskets gets product_basket_aov_cents=$35,
  //     while cohort_product_aov_cents above stays at $10 (line-item revenue only).
  //
  //     This is the conversion-value signal that should drive ad break-even
  //     math — the strategist's resolver writes this to products.aov_cents at
  //     Shopify sync time, replacing the (less informative) per-line metric
  //     for that specific use case.
  //
  //     Iterates ALL orders again (not productOrdersByCustomer) because we need
  //     line items the FILTER above dropped (anything that wasn't this product).
  let basketTotalSum = 0;
  let basketSampleSize = 0;
  for (const order of orders) {
    const items = Array.isArray(order.line_items) ? order.line_items : [];
    if (items.length === 0) continue;
    const containsProduct = items.some((li) => li?.product_id === productId);
    if (!containsProduct) continue;
    let orderTotal = 0;
    let anyLinePriced = false;
    for (const li of items) {
      if (li.unit_price_cents == null || !Number.isFinite(li.unit_price_cents)) continue;
      const qty = Number.isFinite(li.quantity) && li.quantity > 0 ? li.quantity : 1;
      orderTotal += li.unit_price_cents * qty;
      anyLinePriced = true;
    }
    if (anyLinePriced) {
      basketTotalSum += orderTotal;
      basketSampleSize += 1;
    }
  }
  const product_basket_aov_cents = basketSampleSize > 0
    ? Math.round(basketTotalSum / basketSampleSize)
    : null;

  // 7. Product-scoped repeat-purchase interval — median gap (in days) between
  //    consecutive purchases of THIS product, across repeaters only.
  //    Each repeater contributes (orderCount - 1) gaps. Median over the flat
  //    list of all gaps. Null when no repeaters or no timestamps.
  const gapsDays = [];
  for (const [, productOrders] of productOrdersByCustomer) {
    if (productOrders.length < 2) continue;
    const withTimestamps = productOrders
      .map((po) => (po.created_at ? Date.parse(po.created_at) : NaN))
      .filter((t) => Number.isFinite(t))
      .sort((a, b) => a - b);
    for (let i = 1; i < withTimestamps.length; i += 1) {
      const diffMs = withTimestamps[i] - withTimestamps[i - 1];
      if (diffMs >= 0) gapsDays.push(diffMs / (1000 * 60 * 60 * 24));
    }
  }
  const cohort_product_repeat_interval_days = gapsDays.length > 0
    ? Math.round(median(gapsDays))
    : null;

  return {
    cohort_size: cohort.length,
    cohort_repeat_rate,
    cohort_avg_ltv_cents,
    cohort_product_repeat_rate,
    cohort_product_aov_cents,
    product_basket_aov_cents,
    product_basket_aov_sample_size: basketSampleSize,
    cohort_product_repeat_interval_days,
    cohort_customers: cohort,
  };
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function empty() {
  return {
    cohort_size: 0,
    cohort_repeat_rate: 0,
    cohort_avg_ltv_cents: 0,
    cohort_product_repeat_rate: 0,
    cohort_product_aov_cents: null,
    product_basket_aov_cents: null,
    product_basket_aov_sample_size: 0,
    cohort_product_repeat_interval_days: null,
    cohort_customers: [],
  };
}

function toInt(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}
