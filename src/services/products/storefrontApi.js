/**
 * Ask the storefront for its own products, instead of reading them off the page.
 *
 * ⚠️ THIS EXISTS BECAUSE SCRAPING THE HTML DOES NOT WORK ON A MODERN STOREFRONT,
 * and the failure is silent. Measured on aloyoga.com (Shopify Plus): the homepage
 * is 380KB and contains ZERO `/products/` hrefs, and `/collections/all` is 489KB
 * with zero as well — the grid is rendered client-side from an API the markup
 * never names. Link extraction found nothing, so the welcome tutorial told a real
 * customer "I could not find product pages I could read on your site" about a
 * store with thousands of them.
 *
 * ⚠️ AND IT IS FREE, WHICH MATTERS MORE THAN THE ACCURACY. `/products.json` is one
 * unauthenticated request that returns the store's own record: exact titles,
 * exact prices, real image URLs. The Firecrawl path costs up to six billed pages
 * to produce a worse answer. So this is tried FIRST and the crawl is the fallback,
 * not the other way round.
 *
 * ⚠️ NO API KEYS AND NO OAUTH. Both endpoints are the public storefront surfaces
 * every visitor's browser already hits. This is deliberately NOT the Shopify
 * integration — it works before anyone connects anything, which is the whole
 * point at this stage of onboarding.
 */

// A storefront listing is tens of KB. Anything past this is not the endpoint we
// asked for (a soft-404 HTML page, a CDN error) and must not be parsed.
const MAX_BYTES = 2_000_000;
const TIMEOUT_MS = 12_000;

// Some storefronts refuse a bare fetch. This is the same UA the url-preview route
// uses in spirit: honest about being a browser-shaped request, not a disguise.
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; Blot/1.0; +https://blot.dev)",
  Accept: "application/json",
};

/**
 * GET a URL and parse it as JSON, or return null. Never throws.
 *
 * ⚠️ THE CONTENT-TYPE CHECK IS NOT PEDANTRY. A store without the endpoint
 * typically answers 200 with its own HTML 404 page rather than a 404 status, and
 * JSON.parse on 300KB of markup is the slowest possible way to learn that.
 */
async function getJson(url) {
  try {
    const res = await fetch(url, {
      headers: HEADERS,
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return null;
    if (!res.headers.get("content-type")?.includes("json")) return null;
    const length = Number(res.headers.get("content-length") || 0);
    if (length > MAX_BYTES) return null;
    const text = await res.text();
    if (text.length > MAX_BYTES) return null;
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** Shopify's body_html and Woo's description are HTML. Nobody wants tags in a card. */
function plain(html, max = 400) {
  if (typeof html !== "string") return null;
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#39;|&rsquo;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
  return text ? text.slice(0, max) : null;
}

const toCents = (value) => {
  const n = typeof value === "string" ? parseFloat(value.replace(/[^0-9.]/g, "")) : value;
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
};

/**
 * Shopify: `/products.json`, on by default for every store on the platform.
 *
 * ⚠️ THE LOWEST VARIANT PRICE, NOT THE FIRST. Variants come back in the store's
 * own order, which for apparel is usually size — so "the first one" is whichever
 * size the merchant happened to list first, and for a product with a $148 regular
 * and a $98 short that is a coin flip. The lowest is the "from" price an ad would
 * honestly promise.
 */
export async function fetchShopifyProducts(origin, limit) {
  const data = await getJson(`${origin}/products.json?limit=${limit}`);
  const rows = Array.isArray(data?.products) ? data.products : null;
  if (!rows?.length) return [];

  return rows.map((p) => {
    const prices = (p.variants || []).map((v) => toCents(v?.price)).filter(Boolean);
    return {
      title: String(p.title || "").slice(0, 200),
      priceCents: prices.length ? Math.min(...prices) : null,
      // `?v=` cache-busters are part of the CDN URL and must survive.
      imageUrl: p.images?.[0]?.src || null,
      description: plain(p.body_html),
      url: p.handle ? `${origin}/products/${p.handle}` : origin,
    };
  // ⚠️ FILTER BEFORE SLICE. The other order lets a row we are about to discard
  // eat one of the three slots, so a store whose first product has no title
  // hands the owner two products instead of three.
  }).filter((p) => p.title).slice(0, limit);
}

/**
 * WooCommerce: the Store API, public since Woo 5.x and the standard block-theme
 * data source.
 *
 * ⚠️ `prices.price` IS ALREADY IN MINOR UNITS AND MUST NOT BE MULTIPLIED. Woo
 * returns "4900" with `currency_minor_unit: 2`, meaning $49.00. Running that
 * through the same `× 100` the Shopify branch needs would file a $49 product at
 * $4,900 — and price is what Blot sizes budgets and break-even against, so the
 * error would come back out as a daily budget recommendation. Verified against
 * woocommerce.com's own store.
 */
export async function fetchWooProducts(origin, limit) {
  const rows = await getJson(`${origin}/wp-json/wc/store/products?per_page=${limit}`);
  if (!Array.isArray(rows) || !rows.length) return [];

  return rows.map((p) => {
    const minor = Number.isInteger(p?.prices?.currency_minor_unit) ? p.prices.currency_minor_unit : 2;
    const raw = parseFloat(p?.prices?.price);
    // Normalise to cents regardless of what the store's minor unit is: a
    // zero-decimal currency (JPY) reports minor_unit 0, so "4900" is ¥4900.
    const priceCents = Number.isFinite(raw) && raw > 0 ? Math.round((raw / 10 ** minor) * 100) : null;
    return {
      title: String(p.name || "").slice(0, 200),
      priceCents,
      imageUrl: p.images?.[0]?.src || null,
      description: plain(p.description || p.short_description),
      url: p.permalink || origin,
    };
  }).filter((p) => p.title).slice(0, limit); // filter first — see fetchShopifyProducts
}

/**
 * Try every storefront API we know, best first.
 *
 * @returns {Promise<Array>} products, or [] when this is not a platform we can
 *          ask directly — in which case the caller falls back to crawling.
 */
export async function fetchStorefrontProducts(origin, limit) {
  const shopify = await fetchShopifyProducts(origin, limit);
  if (shopify.length) return shopify;
  return fetchWooProducts(origin, limit);
}
