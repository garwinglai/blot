/**
 * Read up to a handful of real products off a website.
 *
 * ⚠️ THIS IS THE WELCOME TUTORIAL'S FIRST MOVE AND IT HAS TO BE FAST, NOT
 * COMPLETE. The owner is watching a chat while it runs, and the point is to put
 * something concrete in the Products panel so the draft campaign we build ten
 * minutes later is about their actual catalogue.
 *
 * ⚠️ TEN, WAS THREE — 2026-09-09, owner's call. Three was chosen when this was
 * purely a tutorial prop. It is now the ONLY path that creates products and ties
 * images to them for a business without Shopify, so what it brings back is what
 * every later ad has to work from. Ten is also the ceiling that protects US: a
 * catalogue of hundreds costs one page each on the crawl branch.
 *
 * ⚠️ THE STOREFRONT'S OWN API IS TRIED FIRST AND USUALLY ANSWERS, so the crawl
 * below is the FALLBACK rather than the plan. Shopify and WooCommerce both expose
 * an unauthenticated products endpoint, which is free, exact, and one request —
 * see storefrontApi.js for the measurement that forced this ordering.
 *
 * ⚠️ THIRTEEN FIRECRAWL PAGES MAXIMUM WHEN IT DOES FALL THROUGH, and none at all
 * when it does not — up from six with the raise to ten. The crawl shape is one
 * homepage read plus up to ten product reads; the two catalogue fallbacks only run
 * when the homepage linked no product at all, and only until one of them yields
 * links.
 *
 * ⚠️ WALL CLOCK BARELY MOVES, WHICH IS WHY TEN IS SAFE HERE. scrapeMultiplePages
 * fetches concurrently and awaits the batch, so ten pages land in about the time
 * three did and the route's 300s ceiling is not in play. What DOES scale linearly
 * is the Firecrawl page charge, and that is the real cost of this raise.
 *
 * ⚠️ THE STOREFRONT BRANCH GETS TEN FOR FREE. Both endpoints take the count as a
 * query parameter, so ten products is the same single request three was.
 *
 * ⚠️ NO MODEL CALL. Prices come from the store's own JSON-LD or they come back
 * null and the owner fills them in. Asking a model to read a price off a page is
 * how a compare-at price or a shipping estimate becomes the number Blot sizes a
 * budget against. See extractProductFromHtml.
 */

import { scrapePage, scrapeMultiplePages } from "@/services/scraping/firecrawl";
import { extractProductLinks, extractProductFromHtml } from "@/services/scraping/priceScraper";
import { fetchStorefrontProducts } from "./storefrontApi";
import { productUrlsFromSitemap } from "./sitemapProducts";

const MAX_PRODUCTS = 10;

/** Shopify parks a full catalogue at the first, WooCommerce at the second. */
const CATALOGUE_PATHS = ["/collections/all", "/shop"];

async function discover(url, want) {
  /**
   * ⚠️ THE SITE'S OWN SITEMAP FIRST, BECAUSE IT IS FREE AND NEARLY UNIVERSAL.
   * Every platform worth selling on publishes one, so this answers for the stores
   * neither branch above could read: custom builds, BigCommerce, Magento,
   * Squarespace, and any grid rendered client-side where the markup names no
   * product at all. It is an ordinary fetch, so when it works it also saves the
   * homepage page charge underneath it.
   */
  const fromSitemap = await productUrlsFromSitemap(url, { limit: want });
  if (fromSitemap.length) return fromSitemap;

  const home = await scrapePage(url, { screenshot: false, images: false, html: true });
  const fromHome = extractProductLinks(home?.html, url);
  if (fromHome.length) return fromHome;

  /**
   * The homepage linked no product — a hero and a "Shop" button, which is most
   * of the sites this will ever see. Try the two conventional catalogue paths.
   *
   * ⚠️ IT STOPS AT THE FIRST PATH THAT YIELDS LINKS, NOT AT THE FIRST PATH IT
   * TRIES. Those are different things and the difference was a bug: an
   * unconditional `break` here meant only `/collections/all` was ever attempted,
   * so every WooCommerce store fell through to an empty result while the comment
   * claimed otherwise. A 404 is a normal answer for a site that has no `/shop`
   * and must not end the search.
   *
   * ⚠️ TWO PATHS, NOT THREE, AND THE CAP IS THE COST. `/collections/all` covers
   * Shopify and `/shop` covers WooCommerce, which is most of the market between
   * them. `/products` is a distant third and would be a third billed page on
   * every site that has none of them.
   */
  for (const path of CATALOGUE_PATHS) {
    let target;
    try {
      target = new URL(path, url).href;
    } catch {
      continue;
    }
    try {
      const page = await scrapePage(target, { screenshot: false, images: false, html: true });
      const links = extractProductLinks(page?.html, target);
      if (links.length) return links;
    } catch {
      // A 404 on /shop is the normal answer for a site that has no /shop, and
      // costs nothing: recordScrapeUsage only fires on a page that came back.
    }
  }
  return [];
}

/**
 * @param {string} url the site to read
 * @param {object} [opts]
 * @param {number} [opts.limit=10] how many products to bring back
 * @returns {Promise<Array<{title, priceCents, imageUrl, description, url}>>}
 */
export async function scrapeSiteProducts(url, { limit = MAX_PRODUCTS } = {}) {
  if (!url) return [];
  const want = Math.min(limit, MAX_PRODUCTS);

  /**
   * ⚠️ ASK BEFORE READING. On the platforms most of this avatar sells on, the
   * store will simply hand over its own catalogue — better data than any crawl
   * can produce, for free, in one request. Only a site that answers neither
   * endpoint is worth spending Firecrawl pages on.
   */
  let origin;
  try {
    origin = new URL(url).origin;
  } catch {
    return [];
  }
  const fromApi = await fetchStorefrontProducts(origin, want);
  if (fromApi.length) return fromApi;

  const links = await discover(url, want);
  if (!links.length) return [];

  const targets = links.slice(0, want);
  const pages = await scrapeMultiplePages(targets, { screenshot: false, images: false, html: true });

  const seen = new Set();
  const products = [];
  for (let i = 0; i < pages.length; i++) {
    const product = extractProductFromHtml(pages[i]?.html, targets[i]);
    if (!product) continue;
    // Variant URLs of one item read as separate products otherwise, and a
    // catalogue of "Blue Tee / Red Tee / Green Tee" is a worse first impression
    // than a catalogue of one.
    const key = product.title.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    products.push(product);
  }
  return products;
}
