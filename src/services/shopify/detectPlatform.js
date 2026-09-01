/**
 * Shopify platform detection from any URL.
 *
 * Detection flow:
 *   1. Short-circuit *.myshopify.com (regex, no fetch)
 *   2. Fetch URL, check headers + first 50KB of HTML for Shopify signals
 *   3. If detected, resolve .myshopify.com domain from HTML
 *
 * Returns: { platform, shopDomain, canonicalUrl, needsManualInput, error }
 */

import { isBlockedUrl } from "@/lib/utils/ssrf";

const FETCH_TIMEOUT = 5000;
const MAX_BODY_BYTES = 50 * 1024; // 50KB

const MYSHOPIFY_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/;

/**
 * Detect if a URL is a Shopify store and resolve the .myshopify.com domain.
 */
export async function detectShopifyFromUrl(rawUrl) {
  // Normalize
  let url = rawUrl.trim();
  if (!url.match(/^https?:\/\//)) url = `https://${url}`;
  if (!url.includes(".") && !url.includes("localhost")) {
    url = url.replace("https://", "https://") + ".com";
  }

  let canonicalUrl = url;
  try { canonicalUrl = new URL(url).origin; } catch { /* use raw */ }

  // Short-circuit: user entered *.myshopify.com directly
  const hostname = safeHostname(url);
  if (hostname && MYSHOPIFY_REGEX.test(hostname)) {
    return { platform: "shopify", shopDomain: hostname, canonicalUrl, needsManualInput: false, error: null };
  }

  // SSRF check
  if (isBlockedUrl(url)) {
    return { platform: null, shopDomain: null, canonicalUrl, needsManualInput: false, error: "Blocked URL" };
  }

  // Fetch with timeout
  let response;
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT);
    response = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; Blot.dev/1.0)" },
      signal: controller.signal,
      redirect: "follow",
    });
    clearTimeout(timeout);
  } catch (err) {
    const msg = err.name === "AbortError" ? "Request timed out" : "Could not reach website";
    return { platform: null, shopDomain: null, canonicalUrl, needsManualInput: false, error: msg };
  }

  /**
   * ⚠️ A REFUSAL IS NOT A VERDICT, AND CONFLATING THE TWO CALLED A REAL SHOPIFY
   * STORE A NON-STORE. The status used to be ignored entirely: a store behind
   * bot protection answers 403 with an HTML challenge page, which carries no
   * Shopify markers, so it fell through to the same "no store here" result as a
   * plain WordPress site. Live on nomohaus.com — Shopify, resolves to
   * 7fe222-36.myshopify.com from a residential address, blocked from Vercel's.
   * The owner was then told their own store was not a Shopify store.
   *
   * Anything we could not actually read comes back as an error so the UI can say
   * "we could not read it" rather than making a claim about what is there.
   */
  if (!response.ok) {
    return {
      platform: null, shopDomain: null, canonicalUrl, needsManualInput: false,
      error: `Site answered ${response.status}`,
    };
  }

  // Not HTML is the same kind of unknown: there is nothing here to read, which
  // is not the same as having read it and found no Shopify.
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
    return {
      platform: null, shopDomain: null, canonicalUrl, needsManualInput: false,
      error: "Site did not return a web page",
    };
  }

  // Check headers for Shopify signals
  const headers = response.headers;
  const isShopifyHeaders =
    headers.has("x-shopify-stage") ||
    headers.has("x-shopid") ||
    (headers.get("powered-by") || "").toLowerCase().includes("shopify");

  // Read first 50KB of body
  let body = "";
  try {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    while (bytes < MAX_BODY_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      body += decoder.decode(value, { stream: true });
      bytes += value.length;
    }
    reader.cancel();
  } catch { /* partial read is fine */ }

  const isShopifyBody =
    body.includes("cdn.shopify.com") ||
    body.includes("Shopify.theme") ||
    body.includes("window.Shopify") ||
    body.includes("shopify-checkout-api-token");

  if (!isShopifyHeaders && !isShopifyBody) {
    return { platform: null, shopDomain: null, canonicalUrl, needsManualInput: false, error: null };
  }

  // Shopify detected — resolve .myshopify.com domain
  const shopDomain = resolveShopDomain(body);

  return {
    platform: "shopify",
    shopDomain,
    canonicalUrl,
    needsManualInput: !shopDomain,
    error: null,
  };
}

/**
 * Extract .myshopify.com domain from HTML body.
 */
function resolveShopDomain(html) {
  // Try Shopify.shop JS variable
  const shopMatch = html.match(/Shopify\.shop\s*=\s*["']([^"']+\.myshopify\.com)["']/);
  if (shopMatch) return shopMatch[1];

  // Try canonical link
  const canonMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']*\.myshopify\.com)[^"']*["']/);
  if (canonMatch) return safeHostname(`https://${canonMatch[1]}`) || null;

  // Try og:url
  const ogMatch = html.match(/<meta[^>]+property=["']og:url["'][^>]+content=["']([^"']*\.myshopify\.com)[^"']*["']/);
  if (ogMatch) return safeHostname(`https://${ogMatch[1]}`) || null;

  // Try window.Shopify = { ... shop: "x.myshopify.com" }
  const windowMatch = html.match(/["']([a-zA-Z0-9-]+\.myshopify\.com)["']/);
  if (windowMatch && MYSHOPIFY_REGEX.test(windowMatch[1])) return windowMatch[1];

  return null;
}

function safeHostname(url) {
  try { return new URL(url).hostname.toLowerCase(); } catch { return null; }
}
