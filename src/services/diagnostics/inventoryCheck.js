/**
 * v5 Phase F — atc_failure stack: Shopify inventory check.
 *
 * Master §17: "Shopify inventory check when Shopify integration connected.
 * Returns { status: 'in_stock' | 'out_of_stock' | 'low_stock' | 'skipped' }."
 *
 * Skips gracefully when Shopify isn't connected or no productHandle was
 * provided — atc_failure can still surface the finding without inventory
 * verdict. low_stock threshold = 10 units total across variants per
 * Shopify's own dashboard convention.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §17 + Shopify Admin GraphQL inventory
 *         | confidence: HIGH (status enum locked in master).
 */

import { memoize } from "./diagnosticCache";
import { createShopifyClient } from "@/services/integrations/shopify";

const LOW_STOCK_THRESHOLD = 10;

const PRODUCT_INVENTORY_QUERY = `
  query productByHandle($handle: String!) {
    productByHandle(handle: $handle) {
      id
      handle
      variants(first: 50) { edges { node { inventoryQuantity } } }
    }
  }
`;

export async function check({ adminClient, userId, productHandle } = {}) {
  if (!adminClient || !userId) return { status: "skipped", reason: "missing_inputs" };
  if (!productHandle) return { status: "skipped", reason: "no_product_handle" };

  return memoize(`inv:${userId}:${productHandle}`, async () => {
    const { data: integration } = await adminClient
      .from("user_integrations")
      .select("shop, access_token, is_active")
      .eq("user_id", userId).eq("platform", "shopify").eq("is_active", true)
      .maybeSingle();
    if (!integration?.shop || !integration?.access_token) {
      return { status: "skipped", reason: "shopify_not_connected" };
    }

    try {
      const client = createShopifyClient(integration.shop, integration.access_token);
      const result = await client.graphql(PRODUCT_INVENTORY_QUERY, { handle: productHandle });
      const product = result?.data?.productByHandle;
      if (!product) return { status: "skipped", reason: "product_not_found" };

      const totalUnits = (product.variants?.edges || [])
        .reduce((sum, { node }) => sum + Number(node.inventoryQuantity || 0), 0);
      let status;
      if (totalUnits <= 0) status = "out_of_stock";
      else if (totalUnits < LOW_STOCK_THRESHOLD) status = "low_stock";
      else status = "in_stock";
      return { status, total_units: totalUnits, product_handle: productHandle };
    } catch (err) {
      return { status: "skipped", reason: `shopify_error: ${err.message}` };
    }
  });
}
