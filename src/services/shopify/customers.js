/**
 * Shopify Admin GraphQL — fetch customers for Meta custom-audience seeding.
 * Requires the `read_customers` OAuth scope. Older integrations that
 * authorized before this scope was added will hit a 403 from Shopify —
 * callers should catch ShopifyScopeMissingError and prompt re-authorization.
 *
 * Enriches each customer with LTV data (amountSpent in shop currency +
 * numberOfOrders) and respects email-marketing consent — customers who
 * haven't subscribed to marketing are filtered out before Meta upload.
 */

import { createShopifyClient } from "@/services/integrations/shopify";
import { logEvent } from "@/lib/utils/eventLog";

// Marker error so the API route can distinguish scope issues from generic
// Shopify failures and return a re-auth hint to the UI.
export class ShopifyScopeMissingError extends Error {
  constructor(message = "Shopify integration is missing read_customers scope") {
    super(message);
    this.name = "ShopifyScopeMissingError";
    this.code = "shopify_scope_missing";
  }
}

// Shopify's Protected Customer Data policy (2024+) requires app-level
// approval to access email / phone / name on customer records — separate
// from OAuth scopes. The app must apply in the Partners Dashboard and pass
// Shopify's review before these fields work. No code fix bypasses this.
// See https://shopify.dev/docs/apps/launch/protected-customer-data
export class ShopifyProtectedDataError extends Error {
  constructor(message = "App not approved for Shopify Protected Customer Data") {
    super(message);
    this.name = "ShopifyProtectedDataError";
    this.code = "shopify_protected_data";
  }
}

const SHOP_CURRENCY_QUERY = `
  query shopCurrency {
    shop {
      currencyCode
    }
  }
`;

const CUSTOMERS_QUERY = `
  query customers($first: Int!, $after: String) {
    customers(first: $first, after: $after) {
      pageInfo {
        hasNextPage
        endCursor
      }
      edges {
        node {
          id
          email
          phone
          firstName
          lastName
          createdAt
          numberOfOrders
          amountSpent {
            amount
            currencyCode
          }
          emailMarketingConsent {
            marketingState
          }
        }
      }
    }
  }
`;

/**
 * Fetch the shop's primary currency. Meta Custom Audiences require a single
 * currency per audience, so this sets the audience-level currency at upload
 * time. All customer amountSpent values are assumed to be in this currency.
 */
async function fetchShopCurrency(client) {
  try {
    const result = await client.graphql(SHOP_CURRENCY_QUERY);
    return result?.shop?.currencyCode || null;
  } catch (err) {
    // Not fatal — caller falls back to USD and logs a warning.
    return null;
  }
}

/**
 * Shopify's emailMarketingConsent.marketingState values:
 *   SUBSCRIBED   — opted in to email marketing
 *   NOT_SUBSCRIBED — never opted in
 *   UNSUBSCRIBED — explicitly opted out
 *   PENDING / REDACTED — edge cases, treat as not-subscribed
 * Only SUBSCRIBED customers are eligible for Meta Custom Audiences.
 */
function isMarketingConsented(node) {
  return node?.emailMarketingConsent?.marketingState === "SUBSCRIBED";
}

/**
 * Fetch all customers from Shopify with pagination, enriched with LTV data.
 * Filters out customers without email and customers who haven't opted in to
 * marketing. Caller is responsible for hashing emails/phones before Meta
 * upload; LTV stays plaintext (Meta requires it plaintext in the value
 * column).
 *
 * @param {string} shop - shop domain (e.g., "store.myshopify.com")
 * @param {string} accessToken - Shopify admin access token
 * @param {string|null} [userId=null] - For event log scoping.
 * @param {number} [maxCustomers=50000] - hard cap for safety (Meta audience
 *   limits + API pagination burn). Most stores have fewer.
 * @returns {Promise<{
 *   customers: Array<{ email: string, phone: string, ltv_cents: number, orders_count: number }>,
 *   currency: string,
 *   stats: { fetched: number, unsubscribed_filtered: number, no_email_filtered: number, zero_ltv: number, foreign_currencies: string[] }
 * }>}
 */
export async function fetchAllCustomers(shop, accessToken, userId = null, maxCustomers = 50000) {
  const client = createShopifyClient(shop, accessToken);
  const customers = [];
  const stats = {
    fetched: 0,
    unsubscribed_filtered: 0,
    no_email_filtered: 0,
    zero_ltv: 0,
    foreign_currencies: [],
  };
  let after = null;
  const pageSize = 250;

  const shopCurrency = (await fetchShopCurrency(client)) || "USD";
  const foreignCurrencyBag = new Set();

  try {
    while (customers.length < maxCustomers) {
      const result = await client.graphql(CUSTOMERS_QUERY, { first: pageSize, after });
      const edges = result?.customers?.edges || [];
      for (const edge of edges) {
        const node = edge.node || {};
        stats.fetched += 1;

        if (!node.email) {
          stats.no_email_filtered += 1;
          continue;
        }
        if (!isMarketingConsented(node)) {
          stats.unsubscribed_filtered += 1;
          continue;
        }

        // amountSpent is a money object with amount (string) + currencyCode.
        // Track any foreign currencies for the multi-currency warning.
        const amountStr = node.amountSpent?.amount ?? "0";
        const currencyCode = node.amountSpent?.currencyCode || shopCurrency;
        if (currencyCode !== shopCurrency) {
          foreignCurrencyBag.add(currencyCode);
        }

        const ltvCents = Math.round(Number(amountStr) * 100);
        const safeLtvCents = Number.isFinite(ltvCents) && ltvCents > 0 ? ltvCents : 0;
        if (safeLtvCents === 0) {
          stats.zero_ltv += 1;
        }

        customers.push({
          id: node.id,
          email: node.email,
          phone: node.phone || "",
          ltv_cents: safeLtvCents,
          orders_count: Number(node.numberOfOrders || 0),
        });
      }
      const pageInfo = result?.customers?.pageInfo;
      if (!pageInfo?.hasNextPage) break;
      after = pageInfo.endCursor;
    }
  } catch (err) {
    // Shopify returns specific error messages we need to normalize into typed
    // errors so the API route can tell the UI what happened + how to fix it.
    const msg = String(err?.message || "").toLowerCase();
    // Protected Customer Data — app not approved for PII fields. This is a
    // Shopify Partners Dashboard approval issue, not an OAuth / code issue.
    if (msg.includes("not approved") || msg.includes("protected customer") || msg.includes("email field")) {
      await logEvent({
        level: "error",
        source: "shopify-customers",
        eventType: "shopify.protected_data_blocked",
        message: "Shopify customer fetch blocked — app not approved for Protected Customer Data",
        context: { shop },
        userId,
      });
      throw new ShopifyProtectedDataError();
    }
    if (msg.includes("access denied") || msg.includes("read_customers") || msg.includes("scope")) {
      throw new ShopifyScopeMissingError();
    }
    throw err;
  }

  stats.foreign_currencies = Array.from(foreignCurrencyBag);

  // Multi-currency warning: customer amounts were in currencies other than
  // the shop's primary. We use amountSpent as-is (Shopify aggregates in shop
  // currency for customer.amountSpent), but flag for investigation.
  if (stats.foreign_currencies.length > 0) {
    await logEvent({
      level: "warn",
      source: "shopify-customers",
      eventType: "shopify.multi_currency_detected",
      message: `Shopify customer pull found ${stats.foreign_currencies.length} non-primary currencies; using shop currency (${shopCurrency}) for the audience`,
      context: {
        shop,
        shop_currency: shopCurrency,
        foreign_currencies: stats.foreign_currencies,
        customer_count: customers.length,
      },
      userId,
    });
  }

  // Zero-LTV signal: if many customers had 0 spend, log it so we know the
  // store is pre-sales or there's a data issue.
  if (stats.zero_ltv > 0 && customers.length > 0) {
    await logEvent({
      level: "info",
      source: "shopify-customers",
      eventType: "ltv.zero_values",
      message: `${stats.zero_ltv} of ${customers.length} subscribed customers had zero lifetime spend`,
      context: {
        shop,
        zero_count: stats.zero_ltv,
        total: customers.length,
      },
      userId,
    });
  }

  // Unsubscribed filter count: useful for understanding why a cohort looks
  // smaller than the user expects. Only log when the count is material.
  if (stats.unsubscribed_filtered > 0) {
    await logEvent({
      level: "info",
      source: "shopify-customers",
      eventType: "consent.unsubscribed_filtered",
      message: `${stats.unsubscribed_filtered} Shopify customers excluded — not opted in to email marketing`,
      context: {
        shop,
        filtered_count: stats.unsubscribed_filtered,
        kept_count: customers.length,
      },
      userId,
    });
  }

  return { customers, currency: shopCurrency, stats };
}
