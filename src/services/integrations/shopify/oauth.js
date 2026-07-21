/**
 * Shopify OAuth & Client
 * Handles authentication flow for Shopify integration
 *
 * Key differences from Meta:
 * - Shopify tokens are permanent (no refresh needed)
 * - Requires shop domain for all requests
 * - Uses Shopify API version 2024-10
 */

import crypto from "crypto";

const SHOPIFY_API_VERSION = "2024-10";
const FETCH_TIMEOUT = 10000; // 10s timeout on all Shopify calls

/**
 * Fetch with timeout wrapper
 */
async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT);

  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    return res;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Validate shop URL format — must be *.myshopify.com
 */
export function validateShopDomain(shop) {
  if (!shop) return null;
  // Strip protocol and trailing slash
  let domain = shop.replace(/^https?:\/\//, "").replace(/\/+$/, "");
  // If user just typed store name, append .myshopify.com
  if (!domain.includes(".")) {
    domain = `${domain}.myshopify.com`;
  }
  // Must match *.myshopify.com
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(domain)) {
    return null;
  }
  return domain;
}

/**
 * Build Shopify OAuth authorization URL
 */
export function buildShopifyAuthUrl(shop, state) {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const apiKey = process.env.SHOPIFY_API_KEY;
  // read_customers enables the customer-list pull for Meta lookalike seeding
  // from the intake wizard. Existing integrations without this scope will hit
  // a 403 on the customers endpoint — UI prompts them to re-authorize.
  const scopes = "read_orders,read_products,read_analytics,read_customers";
  const redirectUri = `${baseUrl}/api/integrations/shopify/callback`;

  const url = new URL(`https://${shop}/admin/oauth/authorize`);
  url.searchParams.set("client_id", apiKey);
  url.searchParams.set("scope", scopes);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("state", state);

  return url.toString();
}

/**
 * Encode shop + user ID into a signed OAuth state parameter (no cookie needed).
 * Mirrors the Canva signed-state pattern — survives the popup round-trip where
 * cookies (CSRF state AND the auth session) can be dropped on the cross-site
 * redirect back from Shopify. The HMAC is the CSRF protection.
 */
export function encodeShopifyState(shop, userId) {
  const secret = process.env.SHOPIFY_API_SECRET;
  if (!secret) throw new Error("SHOPIFY_API_SECRET must be configured");
  const data = JSON.stringify({ s: shop, u: userId, t: Date.now() });
  const sig = crypto.createHmac("sha256", secret).update(data).digest("base64url");
  return Buffer.from(data).toString("base64url") + "." + sig;
}

/**
 * Decode and verify a signed Shopify OAuth state parameter.
 * Returns { shop, userId } or null if invalid/expired.
 */
export function decodeShopifyState(stateParam) {
  try {
    const secret = process.env.SHOPIFY_API_SECRET;
    if (!secret) return null;
    const [dataB64, sig] = (stateParam || "").split(".");
    if (!dataB64 || !sig) return null;
    const data = Buffer.from(dataB64, "base64url").toString();
    const expected = crypto.createHmac("sha256", secret).update(data).digest("base64url");
    if (sig !== expected) return null;
    const parsed = JSON.parse(data);
    if (Date.now() - parsed.t > 600_000) return null;
    return { shop: parsed.s, userId: parsed.u };
  } catch {
    return null;
  }
}

/**
 * Exchange authorization code for permanent access token
 */
export async function exchangeShopifyCode(shop, code) {
  const apiKey = process.env.SHOPIFY_API_KEY;
  const apiSecret = process.env.SHOPIFY_API_SECRET;
  if (!apiKey || !apiSecret) {
    throw new Error("SHOPIFY_API_KEY and SHOPIFY_API_SECRET must be configured");
  }

  const res = await fetchWithTimeout(`https://${shop}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: apiKey, client_secret: apiSecret, code }),
  });

  const data = await res.json();
  if (!res.ok || !data.access_token) {
    throw new Error(data.error_description || data.error || "Failed to exchange code");
  }

  return { accessToken: data.access_token, scope: data.scope };
}

/**
 * Revoke a Shopify access token
 */
export async function revokeShopifyToken(shop, accessToken) {
  try {
    await fetchWithTimeout(`https://${shop}/admin/api/${SHOPIFY_API_VERSION}/access_tokens/current.json`, {
      method: "DELETE",
      headers: { "X-Shopify-Access-Token": accessToken },
    });
  } catch (err) {
    console.warn("[Shopify] Token revocation failed:", err.message);
  }
}

/**
 * Create an authenticated Shopify client
 */
export function createShopifyClient(shop, accessToken) {
  if (!shop || !accessToken) throw new Error("Shop and access token are required");

  const baseUrl = `https://${shop}/admin/api/${SHOPIFY_API_VERSION}`;

  async function request(endpoint, options = {}) {
    const url = `${baseUrl}${endpoint}`;
    const res = await fetchWithTimeout(url, {
      method: options.method || "GET",
      headers: {
        "X-Shopify-Access-Token": accessToken,
        "Content-Type": "application/json",
        ...options.headers,
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });

    if (res.status === 401) {
      const err = new Error("Shopify token revoked or invalid");
      err.code = 401;
      throw err;
    }

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const err = new Error(data.errors || `Shopify API error: ${res.status}`);
      err.code = res.status;
      throw err;
    }

    return res.json();
  }

  async function graphql(query, variables = {}) {
    const url = `https://${shop}/admin/api/${SHOPIFY_API_VERSION}/graphql.json`;
    const res = await fetchWithTimeout(url, {
      method: "POST",
      headers: {
        "X-Shopify-Access-Token": accessToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query, variables }),
    });

    if (res.status === 401) {
      const err = new Error("Shopify token revoked or invalid");
      err.code = 401;
      throw err;
    }

    const data = await res.json();
    if (data.errors) {
      const err = new Error(data.errors[0]?.message || "GraphQL error");
      err.code = res.status;
      err.graphqlErrors = data.errors;
      throw err;
    }

    return data;
  }

  return {
    request,
    graphql,
    getShop: () => request("/shop.json"),
    getOrders: (params = {}) => {
      const query = new URLSearchParams(params).toString();
      return request(`/orders.json${query ? `?${query}` : ""}`);
    },
  };
}
