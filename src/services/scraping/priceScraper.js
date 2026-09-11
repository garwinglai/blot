/**
 * Price Scraper - Extracts product page links from crawled website data.
 *
 * JSON-LD only strategy — highly accurate for Shopify, WooCommerce, BigCommerce.
 * Users can manually enter prices on asset cards for sites without JSON-LD.
 */

/**
 * The path segments a storefront uses to mean "this is one product".
 *
 * ⚠️ SHOPIFY AND WOOCOMMERCE ARE THE FIRST TWO AND THE REST ARE THE LONG TAIL.
 * Only `/product(s)/` was recognised before, so a store on any other platform, or
 * a custom build using `/p/` or `/shop/<handle>`, was invisible even with its
 * catalogue right there in the markup. These are cheap to add because the caller
 * still has to find Product structured data on the page before anything is kept.
 */
const PRODUCT_SEGMENTS = new Set(["product", "products", "p", "item", "items", "shop", "store"]);

/**
 * Paths that look like a product URL and are a listing.
 *
 * ⚠️ `/shop` AND `/store` ARE A PRODUCT SEGMENT AND A CATALOGUE PAGE DEPENDING
 * ONLY ON WHAT FOLLOWS THEM, which is why the handle is checked rather than the
 * prefix. `/shop/all` is a grid and `/shop/blue-widget` is a product, and telling
 * them apart by the last segment is the whole of the difference.
 */
const LISTING_HANDLES = new Set(["all", "shop", "store", "products", "collections", "catalog", "new", "sale"]);

/**
 * Is this path one product, rather than a grid of them?
 *
 * ⚠️ IT NO LONGER REJECTS ANYTHING CONTAINING `collections`, AND THAT WAS A REAL
 * BUG RATHER THAN A COVERAGE GAP. Shopify links products from a collection grid
 * as `/collections/<name>/products/<handle>`, so a blanket skip threw away every
 * link on the `/collections/all` page the crawler falls back to — which is the
 * platform that fallback was written for. The rule is "a product segment with a
 * real handle after it", and a collection in front of that changes nothing.
 *
 * @param {string} pathname already stripped of origin, query and hash.
 */
export function isProductPath(pathname) {
  const segments = pathname.split("/").filter(Boolean);
  if (segments.length < 2) return false;
  // The LAST product segment, so `/collections/x/products/y` reads as a product
  // rather than stopping at a `shop` earlier in the path.
  let at = -1;
  for (let i = 0; i < segments.length - 1; i += 1) {
    if (PRODUCT_SEGMENTS.has(segments[i].toLowerCase())) at = i;
  }
  if (at < 0) return false;
  const handle = segments[at + 1].toLowerCase();
  if (!handle || LISTING_HANDLES.has(handle)) return false;
  // A handle that is only digits is usually a paginated grid (`/shop/2`).
  if (/^\d+$/.test(handle)) return false;
  return true;
}

/**
 * Extract individual product page URLs from HTML.
 * Covers Shopify (/products/handle), WooCommerce (/product/handle), and generic patterns.
 * @param {string} html - Raw HTML of a page
 * @param {string} baseUrl - Base URL for resolving relative links
 * @returns {string[]} Deduplicated absolute URLs
 */
export function extractProductLinks(html, baseUrl) {
  if (!html) return [];
  // Every href, then filtered by shape. The old regex hard-coded `/product(s)/`
  // into the match itself, which is what made widening it a rewrite.
  const linkRegex = /href=["']([^"'#\s]+)/gi;
  const links = new Set();
  let match;
  while ((match = linkRegex.exec(html)) !== null) {
    let resolved;
    try {
      resolved = new URL(match[1].split("?")[0], baseUrl);
    } catch {
      continue; // not a URL we can resolve
    }
    // Same site only: a link to a marketplace listing is not their product page.
    try {
      if (resolved.origin !== new URL(baseUrl).origin) continue;
    } catch {
      continue;
    }
    if (!isProductPath(resolved.pathname)) continue;
    links.add(resolved.href);
  }
  return [...links];
}

/**
 * Every JSON-LD block on a page, parsed and flattened.
 *
 * ⚠️ `@graph` AND BARE ARRAYS BOTH HAPPEN IN THE WILD. Shopify writes one object
 * per script tag, WooCommerce writes a `@graph`, and plenty of themes write an
 * array. Flattening all three here means the caller only ever matches on
 * `@type`.
 */
function parseJsonLd(html) {
  const out = [];
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(html)) !== null) {
    let parsed;
    try {
      parsed = JSON.parse(match[1].trim());
    } catch {
      continue; // a malformed block is not worth failing the page over
    }
    const items = Array.isArray(parsed) ? parsed : [parsed];
    for (const item of items) {
      if (!item || typeof item !== "object") continue;
      if (Array.isArray(item["@graph"])) out.push(...item["@graph"].filter(Boolean));
      else out.push(item);
    }
  }
  return out;
}

const typeIs = (node, want) => {
  const t = node?.["@type"];
  return Array.isArray(t) ? t.includes(want) : t === want;
};

/** The lowest advertised price on a Product node, in cents, or null. */
function priceCentsOf(node) {
  const offers = Array.isArray(node.offers) ? node.offers : node.offers ? [node.offers] : [];
  const prices = offers
    .flatMap((o) => [o?.price, o?.lowPrice, o?.priceSpecification?.price])
    .map((p) => (typeof p === "string" ? parseFloat(p.replace(/[^0-9.]/g, "")) : p))
    .filter((n) => typeof n === "number" && Number.isFinite(n) && n > 0);
  if (!prices.length) return null;
  return Math.round(Math.min(...prices) * 100);
}

/** The first usable absolute image URL on a Product node. */
function imageOf(node, baseUrl) {
  const raw = node.image;
  const candidates = Array.isArray(raw) ? raw : [raw];
  for (const c of candidates) {
    const url = typeof c === "string" ? c : c?.url;
    if (typeof url !== "string" || !url) continue;
    try {
      const abs = new URL(url, baseUrl).href;
      if (abs.startsWith("https://")) return abs;
    } catch { /* skip */ }
  }
  return null;
}

/**
 * One product read off a product page.
 *
 * ⚠️ JSON-LD OR NOTHING, WHICH IS A DELIBERATE FLOOR RATHER THAN A GAP. Shopify,
 * WooCommerce and BigCommerce all emit it, which is most of the market, and what
 * it says is what the store itself says. The alternative — guessing a price out
 * of the rendered text — is how a shipping estimate or a struck-through compare
 * price becomes the number Blot sizes a budget against. A missing product the
 * owner adds by hand is a smaller problem than a confidently wrong price.
 *
 * @returns {{title:string, priceCents:number|null, imageUrl:string|null, description:string|null, url:string}|null}
 */
export function extractProductFromHtml(html, pageUrl) {
  if (!html) return null;
  const node = parseJsonLd(html).find((n) => typeIs(n, "Product"));
  if (!node) return null;
  const title = typeof node.name === "string" ? node.name.trim() : "";
  if (!title) return null;
  const description = typeof node.description === "string" ? node.description.trim().slice(0, 500) : null;
  return {
    title: title.slice(0, 200),
    priceCents: priceCentsOf(node),
    imageUrl: imageOf(node, pageUrl),
    description: description || null,
    url: pageUrl,
  };
}
