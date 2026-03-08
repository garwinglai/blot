/**
 * Price Scraper - Extracts product prices from crawled website data
 * and matches them to existing product image assets.
 *
 * JSON-LD only strategy — highly accurate for Shopify, WooCommerce, BigCommerce.
 * Users can manually enter prices on asset cards for sites without JSON-LD.
 */

/** Extract Product JSON-LD entries from HTML */
function findJsonLdProducts(html) {
  if (!html) return [];
  const products = [];
  const regex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;

  while ((match = regex.exec(html)) !== null) {
    try {
      const data = JSON.parse(match[1]);
      const items = data["@graph"] || [data];
      for (const item of items.flat()) {
        if (item["@type"] !== "Product" || !item.offers) continue;
        const offers = Array.isArray(item.offers) ? item.offers : [item.offers];
        for (const offer of offers) {
          const price = parseFloat(offer.price || offer.lowPrice);
          if (!isNaN(price) && price > 0) {
            products.push({
              name: item.name || "Unknown",
              priceCents: Math.round(price * 100),
              currency: offer.priceCurrency || "USD",
              imageUrl: Array.isArray(item.image) ? item.image[0] : item.image || null,
              sourceUrl: null, // Set by caller
            });
          }
        }
      }
    } catch { /* skip malformed JSON-LD */ }
  }
  return products;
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
 * Extract product prices from crawl data using JSON-LD structured data.
 * @param {object} crawlData - Result from smartCrawlBrand
 * @returns {Promise<Array<{name,priceCents,currency,imageUrl,sourceUrl}>>}
 */
export async function extractPricesFromCrawl(crawlData) {
  try {
    const allPrices = [];
    const pages = [
      { url: crawlData.homepage?.url, html: crawlData.homepage?.html },
      ...(crawlData.additionalPages || []).map(p => ({ url: p.url, html: p.html })),
    ];

    for (const page of pages) {
      const jsonLdPrices = findJsonLdProducts(page.html);
      if (jsonLdPrices.length > 0) {
        allPrices.push(...jsonLdPrices.map(p => ({ ...p, sourceUrl: page.url })));
      }
    }

    // Deduplicate by name (keep first occurrence)
    const seen = new Set();
    return allPrices.filter(p => {
      const key = p.name.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  } catch {
    return [];
  }
}

/** Compare URLs ignoring query params and protocol differences */
function urlsMatch(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  try {
    const urlA = new URL(a);
    const urlB = new URL(b);
    return urlA.hostname === urlB.hostname &&
      urlA.pathname.replace(/\/$/, "") === urlB.pathname.replace(/\/$/, "");
  } catch {
    return false;
  }
}

/** Normalize text for fuzzy matching */
function normalize(str) { return (str || "").toLowerCase().replace(/[^a-z0-9\s]/g, "").trim(); }

/** Check word overlap between two strings */
function hasWordOverlap(a, b) {
  const wordsA = normalize(a).split(/\s+/).filter(w => w.length > 2);
  const wordsB = normalize(b).split(/\s+/).filter(w => w.length > 2);
  return wordsA.some(w => wordsB.includes(w));
}

/** Extract slug from URL path */
function extractSlug(url) {
  try { return decodeURIComponent(new URL(url).pathname.split("/").filter(Boolean).pop() || ""); }
  catch { return ""; }
}

/**
 * Match scraped prices to existing assets and update price_cents in DB.
 * @param {Array} scrapedPrices - From extractPricesFromCrawl
 * @param {Array} assets - Asset records from assets table
 * @param {object} supabase - Supabase client
 * @returns {Promise<{matched: number, total: number}>}
 */
export async function matchPricesToAssets(scrapedPrices, assets, supabase) {
  try {
    const updates = [];
    for (const sp of scrapedPrices) {
      const slug = extractSlug(sp.sourceUrl || "");
      const asset = assets.find(a =>
        (sp.imageUrl && urlsMatch(sp.imageUrl, a.source_url)) ||
        (slug && a.source_url?.includes(slug)) ||
        (slug && normalize(a.description || "").includes(normalize(slug))) ||
        hasWordOverlap(sp.name, a.description || "") ||
        hasWordOverlap(sp.name, a.file_name || "")
      );
      if (asset) {
        updates.push({ asset, sp });
      }
    }

    // Batch all DB writes in parallel
    await Promise.all(updates.map(({ asset, sp }) => {
      console.log(`[Price Scraper] Matched: ${sp.name} -> ${asset.file_name} $${(sp.priceCents / 100).toFixed(2)}`);
      return supabase.from("assets").update({ price_cents: sp.priceCents }).eq("id", asset.id);
    }));

    return { matched: updates.length, total: scrapedPrices.length };
  } catch {
    return { matched: 0, total: 0 };
  }
}
