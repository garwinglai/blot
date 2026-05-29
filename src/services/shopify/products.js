/**
 * Shopify Admin GraphQL — fetch products with prices and cost data
 * Uses the existing createShopifyClient for auth + request handling
 */

import { createShopifyClient } from "@/services/integrations/shopify";

const PRODUCTS_QUERY = `
  query getProducts($first: Int!) {
    products(first: $first, sortKey: TITLE) {
      edges {
        node {
          id
          title
          handle
          status
          productType
          description(truncateAt: 1500)
          images(first: 1) {
            edges {
              node { url altText }
            }
          }
          variants(first: 5) {
            edges {
              node {
                id
                title
                price
                inventoryItem {
                  unitCost {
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
 * Fetch products from Shopify with pricing and cost data
 * @returns {{ products: Array<{ id, title, status, productType, description, image, variants }> }}
 */
export async function fetchProducts(shop, accessToken, limit = 50) {
  const client = createShopifyClient(shop, accessToken);
  const result = await client.graphql(PRODUCTS_QUERY, { first: limit });

  const products = (result.data?.products?.edges || []).map(({ node }) => ({
    id: node.id,
    title: node.title,
    handle: node.handle,
    status: node.status,
    productType: node.productType,
    description: node.description?.trim() || null,
    image: node.images?.edges?.[0]?.node?.url || null,
    variants: (node.variants?.edges || []).map(({ node: v }) => ({
      id: v.id,
      title: v.title,
      price: v.price,
      costPerItem: v.inventoryItem?.unitCost?.amount || null,
      currency: v.inventoryItem?.unitCost?.currencyCode || null,
    })),
  }));

  return { products };
}
