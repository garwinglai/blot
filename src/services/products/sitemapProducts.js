import { isProductPath } from "@/services/scraping/priceScraper";

/**
 * Ask the site for its own list of URLs, and keep the ones that are products.
 *
 * ⚠️ IT IS FREE AND IT IS NEARLY UNIVERSAL, WHICH IS WHY IT GOES FIRST. Every
 * platform worth selling on publishes a sitemap because search engines require
 * one, so this answers for stores that the storefront endpoints do not cover and
 * the crawler cannot read: custom builds, BigCommerce, Magento, Squarespace, and
 * any grid rendered client-side where the markup names no product at all. It is
 * an ordinary fetch, so it costs no Firecrawl page and nothing to be wrong about.
 *
 * ⚠️ IT FINDS URLS, NOT PRODUCTS. The caller still reads each page for its own
 * structured data, so a false positive here costs one page read and produces
 * nothing, rather than inventing a product. That is what lets the URL shapes be
 * generous.
 *
 * ⚠️ IT NEVER THROWS. A site with no sitemap, a sitemap behind Cloudflare, or
 * 40MB of XML are all ordinary answers, and none of them is a reason to fail a
 * step whose next move is a paid crawl that might still work.
 */

// A sitemap is text. Anything past this is not an answer we can use, and parsing
// it is the slowest possible way to find that out.
const MAX_BYTES = 5_000_000;
const TIMEOUT_MS = 8_000;

/**
 * ⚠️ TWO LEVELS, NOT A RECURSIVE WALK. `/sitemap.xml` is usually an INDEX rather
 * than a list of pages — Shopify's points at `sitemap_products_1.xml` and friends
 * — so one level of following is the difference between working and finding
 * nothing. Past that it is a crawl, on a file we are reading for free precisely
 * because we do not want to crawl.
 */
const MAX_CHILDREN = 3;

// Some hosts refuse a bare fetch. The same honest browser-shaped request the
// storefront endpoints use.
const HEADERS = {
  "User-Agent": "Mozilla/5.0 (compatible; Blot/1.0; +https://blot.dev)",
  Accept: "application/xml,text/xml,*/*",
};

/** GET a URL as text, or null. Never throws. */
async function getText(url) {
  try {
    const res = await fetch(url, {
      headers: HEADERS,
      signal: AbortSignal.timeout(TIMEOUT_MS),
      redirect: "follow",
    });
    if (!res.ok) return null;
    /**
     * ⚠️ THE CONTENT TYPE CHECK IS NOT PEDANTRY. A site without a sitemap
     * typically answers 200 with its own HTML 404 page rather than a 404 status,
     * and every `<loc>` regex below would then run over a page of markup.
     */
    const type = res.headers.get("content-type") || "";
    if (!/xml|text\/plain/i.test(type)) return null;
    const size = Number(res.headers.get("content-length") || 0);
    if (size > MAX_BYTES) return null;
    const text = await res.text();
    return text.length > MAX_BYTES ? null : text;
  } catch {
    return null;
  }
}

/** Every `<loc>` in a sitemap or sitemap index. */
function locations(xml) {
  const out = [];
  const re = /<loc>\s*([^<\s]+)\s*<\/loc>/gi;
  let match;
  while ((match = re.exec(xml)) !== null) out.push(match[1]);
  return out;
}

const isIndex = (xml) => /<sitemapindex/i.test(xml);

/**
 * ⚠️ THE CHILD SITEMAPS ARE ORDERED BY HOW LIKELY THEY ARE TO HOLD PRODUCTS.
 * A large store publishes a page sitemap, a blog sitemap, a collection sitemap
 * and a product sitemap, and taking the first three in document order routinely
 * spent the whole budget on blog posts. The filename says which is which on
 * every platform that splits them.
 */
function rankChildren(urls) {
  return [...urls].sort((a, b) => {
    const score = (u) => (/product/i.test(u) ? 0 : /collection|shop|store/i.test(u) ? 1 : 2);
    return score(a) - score(b);
  });
}

/**
 * Product page URLs the site lists about itself.
 *
 * @param {string} origin e.g. "https://example.com"
 * @param {object} [opts]
 * @param {number} [opts.limit=10] how many URLs to return.
 * @returns {Promise<string[]>} absolute URLs, same origin, never throws.
 */
export async function productUrlsFromSitemap(origin, { limit = 10 } = {}) {
  let root;
  try {
    root = new URL("/sitemap.xml", origin);
  } catch {
    return [];
  }

  const xml = await getText(root.href);
  if (!xml) return [];

  const found = new Set();
  const keep = (urls) => {
    for (const raw of urls) {
      if (found.size >= limit) return;
      let parsed;
      try {
        parsed = new URL(raw);
      } catch {
        continue;
      }
      if (parsed.origin !== root.origin) continue;
      if (!isProductPath(parsed.pathname)) continue;
      found.add(parsed.href);
    }
  };

  if (!isIndex(xml)) {
    keep(locations(xml));
    return [...found];
  }

  /**
   * ⚠️ THE CHILDREN ARE FETCHED CONCURRENTLY AND A FAILURE IS PER CHILD. One
   * slow sitemap must not cost the products listed in the other two, and this
   * sits in front of an owner watching a chat.
   */
  const children = rankChildren(locations(xml)).slice(0, MAX_CHILDREN);
  const pages = await Promise.all(children.map((c) => getText(c)));
  for (const page of pages) {
    if (!page || found.size >= limit) continue;
    keep(locations(page));
  }
  return [...found];
}
