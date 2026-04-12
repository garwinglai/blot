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
