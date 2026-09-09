/**
 * Price Scraper - Extracts product page links from crawled website data.
 *
 * JSON-LD only strategy — highly accurate for Shopify, WooCommerce, BigCommerce.
 * Users can manually enter prices on asset cards for sites without JSON-LD.
 */

/**
 * Extract individual product page URLs from HTML.
 * Covers Shopify (/products/handle), WooCommerce (/product/handle), and generic patterns.
 * @param {string} html - Raw HTML of a page
 * @param {string} baseUrl - Base URL for resolving relative links
 * @returns {string[]} Deduplicated absolute URLs
 */
export function extractProductLinks(html, baseUrl) {
  if (!html) return [];
  const linkRegex = /href=["']((?:https?:\/\/[^"']*)?\/products?\/[^"'#]+)/gi;
  const links = new Set();
  let match;
  while ((match = linkRegex.exec(html)) !== null) {
    const path = match[1].split("?")[0];
    // Must have a slug after /product(s)/ — skip bare /products/ or /products
    const segments = path.replace(/^https?:\/\/[^/]+/, "").split("/").filter(Boolean);
    if (segments.length < 2) continue;
    // Skip collection/category sub-paths
    if (segments.includes("collections")) continue;
    try {
      links.add(new URL(path, baseUrl).href);
    } catch { /* skip invalid URLs */ }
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
