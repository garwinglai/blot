/**
 * Product-cohort metrics — deterministic math for "customers who have bought
 * a specific product." Used by plan drafting to decide:
 *   - Is retention advertising justified for this product? (cohort_repeat_rate)
 *   - Is the cohort large enough to seed a Value-Based Lookalike? (cohort_size)
 *   - What's the average lifetime spend of these customers? (cohort_avg_ltv_cents)
 *
 * Why account-wide LTV, not product-specific revenue:
 *   Meta's Value-Based Lookalike looks for "people who resemble my highest-
 *   total-value customers." The signal is strongest when fed each customer's
 *   full relationship value, not their spend on one SKU. Cohort MEMBERSHIP is
 *   product-specific; LTV MAGNITUDE is account-wide.
 *
 * Why orders_count for repeat rate:
 *   "Did this cohort come back for anything?" answers whether retention ads
 *   can earn their budget, regardless of what they bought on return.
 *
 * Pure function. No I/O. No external calls.
 */

/**
 * @typedef {Object} OrderInput
 * @property {string|number} id
 * @property {string|number|null} customer_id
 * @property {Array<{ product_id: string|number }>} line_items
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
 * @property {number} cohort_repeat_rate — fraction (0..1) of cohort with >1 order
 * @property {number} cohort_avg_ltv_cents — integer cents, averaged across cohort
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

  // 1. Unique customers who bought this product at least once.
  const cohortCustomerIds = new Set();
  for (const order of orders) {
    if (order?.customer_id == null) continue;
    const items = Array.isArray(order.line_items) ? order.line_items : [];
    const hit = items.some((li) => li?.product_id === productId);
    if (hit) cohortCustomerIds.add(order.customer_id);
  }

  if (cohortCustomerIds.size === 0) return empty();

  // 2. Look up the full customer records for that cohort.
  const cohort = [];
  for (const c of customers) {
    if (c?.id == null) continue;
    if (!cohortCustomerIds.has(c.id)) continue;
    cohort.push({
      id: c.id,
      email: c.email,
      total_spent_cents: toInt(c.total_spent_cents),
      orders_count: toInt(c.orders_count),
    });
  }

  if (cohort.length === 0) return empty();

  // 3. Repeat rate — customers who have >1 order (any product) / cohort size.
  //    Using >1 (not >=2) in case orders_count is stored as a float upstream.
  const repeaters = cohort.filter((c) => c.orders_count > 1).length;
  const cohort_repeat_rate = repeaters / cohort.length;

  // 4. Average LTV — account-wide total_spent across cohort members.
  //    Integer-safe: sum cents, integer-divide by size.
  const sum = cohort.reduce((acc, c) => acc + c.total_spent_cents, 0);
  const cohort_avg_ltv_cents = Math.round(sum / cohort.length);

  return {
    cohort_size: cohort.length,
    cohort_repeat_rate,
    cohort_avg_ltv_cents,
    cohort_customers: cohort,
  };
}

function empty() {
  return {
    cohort_size: 0,
    cohort_repeat_rate: 0,
    cohort_avg_ltv_cents: 0,
    cohort_customers: [],
  };
}

function toInt(v) {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}
