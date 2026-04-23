/**
 * Shopify Admin GraphQL — fetch orders with line_items for product-cohort
 * computation.
 *
 * Used by Phase 4 plan drafting to compute product-cohort metrics (size,
 * repeat rate, LTV distribution) for the retention ad set decision.
 *
 * Scope required: read_orders (already part of our baseline OAuth scopes).
 *
 * What we pull per order:
 *   - id
 *   - createdAt (used for product repeat-purchase interval math)
 *   - customer.id (to correlate with customer records)
 *   - line_items[].product.id (to filter to the advertised product cohort)
 *   - line_items[].quantity
 *   - line_items[].originalUnitPriceSet.shopMoney.{amount, currencyCode}
 *     (product-scoped AOV. Uses SHOP money — we handle currency-mixing in the
 *     cohort math by only averaging same-currency rows.)
 *
 * Account-wide spend still comes from customer.amountSpent (in customers.js),
 * which Shopify pre-aggregates. This file's price fields exist SOLELY for
 * product-scoped metrics (product AOV, product repeat-purchase interval) —
 * not for account-wide LTV.
 */

import { createShopifyClient } from "@/services/integrations/shopify";
import { logEvent } from "@/lib/utils/eventLog";

const ORDERS_QUERY = `
  query orders($first: Int!, $after: String) {
    orders(first: $first, after: $after, sortKey: CREATED_AT, reverse: true) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          createdAt
          customer {
            id
          }
          lineItems(first: 50) {
            edges {
              node {
                quantity
                product {
                  id
                }
                originalUnitPriceSet {
                  shopMoney {
                    amount
                    currencyCode
                  }
                }
              }
            }
          }
        }
      }
    }
  }
`;

/**
 * Fetch orders from Shopify, paginated. Returns normalized shape matching
 * computeProductCohortMetrics's input contract:
 *   [{ id, customer_id, line_items: [{ product_id }] }]
 *
 * @param {string} shop — shop domain (e.g. "store.myshopify.com")
 * @param {string} accessToken — Shopify admin access token
 * @param {Object} [options]
 * @param {string|null} [options.userId] — for event log scoping
 * @param {number} [options.maxOrders=5000] — hard cap for safety
 * @returns {Promise<Array<{id: string, created_at: string|null, customer_id: string|null, line_items: Array<{product_id: string, quantity: number, unit_price_cents: number|null, currency_code: string|null}>}>>}
 */
export async function fetchAllOrders(shop, accessToken, { userId = null, maxOrders = 5000 } = {}) {
  const client = createShopifyClient(shop, accessToken);
  const orders = [];
  let after = null;
  const pageSize = 250;

  try {
    while (orders.length < maxOrders) {
      const result = await client.graphql(ORDERS_QUERY, { first: pageSize, after });
      const edges = result?.orders?.edges || [];
      for (const edge of edges) {
        const node = edge.node || {};
        const lineItems = (node.lineItems?.edges || [])
          .map((li) => {
            const n = li.node || {};
            const product_id = n.product?.id;
            if (!product_id) return null;
            const money = n.originalUnitPriceSet?.shopMoney;
            const amountStr = money?.amount;
            const unit_price_cents = amountStr != null && Number.isFinite(Number(amountStr))
              ? Math.round(Number(amountStr) * 100)
              : null;
            return {
              product_id,
              quantity: Number.isFinite(Number(n.quantity)) ? Number(n.quantity) : 1,
              unit_price_cents,
              currency_code: money?.currencyCode || null,
            };
          })
          .filter(Boolean);
        orders.push({
          id: node.id,
          created_at: node.createdAt || null,
          customer_id: node.customer?.id || null,
          line_items: lineItems,
        });
      }
      const pageInfo = result?.orders?.pageInfo;
      if (!pageInfo?.hasNextPage) break;
      after = pageInfo.endCursor;
    }
  } catch (err) {
    await logEvent({
      level: "warn",
      source: "shopify-orders",
      eventType: "shopify.orders_fetch_failed",
      message: "Shopify orders fetch failed; downstream cohort math will fall back to null.",
      context: { shop, err: err?.message, orders_so_far: orders.length },
      userId,
    });
    // Return what we got — partial data is better than nothing for cohort metrics.
    return orders;
  }

  return orders;
}
