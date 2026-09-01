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

import { promises as dns } from "dns";
import { isBlockedUrl } from "@/lib/utils/ssrf";

const FETCH_TIMEOUT = 5000;
const MAX_BODY_BYTES = 50 * 1024; // 50KB

const MYSHOPIFY_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/;


const DNS_TIMEOUT = 2000;

/**
 * Shopify's published address for apex domains. A heuristic, and knowingly so:
 * if Shopify ever moves it this stops firing and we fall back to saying we could
 * not tell, which is the honest answer rather than a wrong one.
 */
const SHOPIFY_IP_PREFIX = "23.227.38.";

/** `store.myshopify.com`, with the trailing dot DNS answers carry. */
const SHOPIFY_CNAME = /^([a-z0-9][a-z0-9-]*)\.myshopify\.com\.?$/;

/**
 * One DNS question, bounded, never throwing. The timer is cleared rather than
 * left to expire: six of these run per lookup and an uncleared one holds the
 * function alive for two seconds after the answer is already in hand.
 */
const lookup = async (fn, name) => {
  let timer;
  try {
    return await Promise.race([
      fn(name),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("dns timeout")), DNS_TIMEOUT); }),
    ]);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
};

/**
 * Ask DNS whether this is a Shopify store.
 *
 * ⚠️ THIS EXISTS BECAUSE THE HTTP CHECK CAN BE REFUSED AND DNS CANNOT. A store on
 * Cloudflare answers a datacenter address with a challenge page — often a 200 —
 * that carries neither the `powered-by: Shopify` header nor a single
 * cdn.shopify.com in its body. Read over HTTP from Vercel, a real store looks
 * exactly like a Wix site. Live on nomohaus.com, whose owner was told their own
 * store was not a Shopify store while its DNS said `7fe222-36.myshopify.com`.
 *
 * ⚠️ A CNAME OFTEN NAMES THE STORE, WHICH IS THE WHOLE ANSWER. nomohaus.com
 * points at its store domain directly; allbirds.com points at `shops.myshopify
 * .com`, Shopify's shared entry point, which proves Shopify and names no store.
 * Both are worth having — one connects, the other asks one short question.
 *
 * @returns {Promise<{ shopDomain: string|null } | null>} null means DNS knows nothing.
 */
async function shopifyFromDns(hostname) {
  if (!hostname) return null;
  const bare = hostname.replace(/^www\./, "");
  const names = [...new Set([hostname, `www.${bare}`, bare])];

  const cnames = (await Promise.all(names.map((n) => lookup(dns.resolveCname, n)))).flat();
  for (const target of cnames) {
    const label = String(target).toLowerCase().match(SHOPIFY_CNAME)?.[1];
    if (!label) continue;
    // "shops" is the shared entry point and names nobody in particular.
    return { shopDomain: label === "shops" ? null : `${label}.myshopify.com` };
  }

  const addresses = (await Promise.all(names.map((n) => lookup(dns.resolve4, n)))).flat();
  if (addresses.some((ip) => String(ip).startsWith(SHOPIFY_IP_PREFIX))) return { shopDomain: null };

  return null;
}

/**
 * The one place this gives up, so DNS is consulted on every route to a negative.
 *
 * ⚠️ EVERY FAILURE USED TO RETURN ON THE SPOT, which is how a blocked fetch and a
 * genuinely non-Shopify site ended up indistinguishable to the caller. Funnelling
 * them here means a signal that survives bot protection gets its say before we
 * tell somebody their store is not a store.
 */
async function concede(hostname, canonicalUrl, error) {
  const viaDns = await shopifyFromDns(hostname);
  if (viaDns) {
    return {
      platform: "shopify",
      shopDomain: viaDns.shopDomain,
      canonicalUrl,
      needsManualInput: !viaDns.shopDomain,
      error: null,
    };
  }
  return { platform: null, shopDomain: null, canonicalUrl, needsManualInput: false, error };
}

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
    return concede(hostname, canonicalUrl, msg);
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
    return concede(hostname, canonicalUrl, `Site answered ${response.status}`);
  }

  // Not HTML is the same kind of unknown: there is nothing here to read, which
  // is not the same as having read it and found no Shopify.
  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
    return concede(hostname, canonicalUrl, "Site did not return a web page");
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

  /**
   * ⚠️ READ IT, FOUND NOTHING — AND THAT STILL IS NOT THE LAST WORD. A Cloudflare
   * challenge is a perfectly ordinary 200 of perfectly ordinary HTML with no
   * Shopify anywhere in it, which is indistinguishable from a Wix site until DNS
   * is asked. Only concede() gets to conclude there is no store here.
   */
  if (!isShopifyHeaders && !isShopifyBody) {
    return concede(hostname, canonicalUrl, null);
  }

  // Shopify detected. The page usually names the store; DNS often does too, and
  // between them the visitor is spared having to go and look it up.
  const shopDomain = resolveShopDomain(body) || (await shopifyFromDns(hostname))?.shopDomain || null;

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
