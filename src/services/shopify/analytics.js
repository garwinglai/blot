/**
 * Shopify Analytics via ShopifyQL
 * Uses Shopify GraphQL Admin API to query analytics data
 * Requires read_analytics scope — available on Shopify Basic ($39/mo) and above
 *
 * API version: 2024-10 (pinned for query stability)
 */

import { createShopifyClient } from "@/services/integrations/shopify";

const SHOPIFYQL_QUERY = `
  query shopifyqlQuery($query: String!) {
    shopifyqlQuery(query: $query) {
      __typename
      ... on TableResponse {
        tableData {
          rowData
          columns {
            name
            dataType
          }
        }
      }
      ... on PolarisVizResponse {
        data {
          key
          data {
            key
            value
          }
        }
      }
    }
  }
`;

/**
 * Execute a ShopifyQL query
 * Returns { rows, columns } or { unavailable: true } if plan doesn't support it
 */
async function queryShopifyQL(shop, accessToken, query) {
  const client = createShopifyClient(shop, accessToken);

  try {
    const result = await client.graphql(SHOPIFYQL_QUERY, { query });
    const response = result.data?.shopifyqlQuery;

    if (!response || response.__typename === "Error") {
      return { unavailable: true };
    }

    if (response.__typename === "TableResponse") {
      return transformTableResponse(response.tableData);
    }

    return { rows: [], columns: [] };
  } catch (err) {
    // ShopifyQL not available: 403 (Starter plan), access denied, or schema missing (dev stores)
    if (
      err.code === 403 ||
      err.message?.includes("access") ||
      err.graphqlErrors?.length > 0
    ) {
      return { unavailable: true };
    }
    throw err;
  }
}

/**
 * Transform ShopifyQL TableResponse into { rows: [{...}], columns: [...] }
 */
function transformTableResponse(tableData) {
  try {
    const columns = tableData.columns.map((c) => c.name);
    const rows = tableData.rowData.map((row) => {
      const obj = {};
      columns.forEach((col, i) => {
        obj[col] = row[i];
      });
      return obj;
    });
    return { rows, columns };
  } catch {
    return { rows: [], columns: [] };
  }
}

/**
 * Get traffic overview for last N days
 * Returns: { sessions, pageviews, bounceRate, conversionRate } or { unavailable: true }
 */
export async function getTrafficOverview(shop, accessToken, days = 30) {
  const since = daysAgo(days);
  const query = `
    FROM sessions
    SINCE ${since}
    SHOW sum(sessions) AS sessions,
         sum(pageviews) AS pageviews,
         avg(bounce_rate) AS bounce_rate,
         avg(conversion_rate) AS conversion_rate
  `;

  const result = await queryShopifyQL(shop, accessToken, query);
  if (result.unavailable) return { unavailable: true };

  const row = result.rows?.[0];
  if (!row) {
    return { sessions: 0, pageviews: 0, bounceRate: 0, conversionRate: 0 };
  }

  return {
    sessions: parseNum(row.sessions),
    pageviews: parseNum(row.pageviews),
    bounceRate: parseFloat(row.bounce_rate) || 0,
    conversionRate: parseFloat(row.conversion_rate) || 0,
  };
}

/**
 * Get traffic sources for last N days
 * Returns: [{ source, sessions, orders, conversionRate }] or { unavailable: true }
 */
export async function getTrafficSources(shop, accessToken, days = 30) {
  const since = daysAgo(days);
  const query = `
    FROM sessions
    SINCE ${since}
    SHOW sum(sessions) AS sessions,
         sum(orders) AS orders,
         avg(conversion_rate) AS conversion_rate
    GROUP BY referrer_source
    ORDER BY sessions DESC
    LIMIT 10
  `;

  const result = await queryShopifyQL(shop, accessToken, query);
  if (result.unavailable) return { unavailable: true };

  return (result.rows || []).map((row) => ({
    source: row.referrer_source || "direct",
    sessions: parseNum(row.sessions),
    orders: parseNum(row.orders),
    conversionRate: parseFloat(row.conversion_rate) || 0,
  }));
}

function daysAgo(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().split("T")[0];
}

function parseNum(val) {
  const n = parseInt(val, 10);
  return isNaN(n) ? 0 : n;
}
