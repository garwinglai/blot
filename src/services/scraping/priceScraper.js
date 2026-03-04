/**
 * Price Scraper - Extracts product prices from crawled website data
 * and matches them to existing product image assets.
 *
 * Two-layer strategy: JSON-LD structured data (primary), AI markdown parsing (fallback).
 * All failures handled silently per user decision.
 */

import { generateTextWithFallback } from "@/lib/ai";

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

const PRICE_PATTERN = /\$\d+(\.\d{2})?/;

/**
 * Extract product prices from crawl data using JSON-LD + AI fallback.
 * @param {object} crawlData - Result from smartCrawlBrand
 * @returns {Promise<Array<{name,priceCents,currency,imageUrl,sourceUrl}>>}
 */
export async function extractPricesFromCrawl(crawlData) {
  try {
    const allPrices = [];
    const pages = [
      { url: crawlData.homepage?.url, html: crawlData.homepage?.html, markdown: crawlData.homepage?.markdown },
      ...(crawlData.additionalPages || []).map(p => ({ url: p.url, html: null, markdown: p.markdown })),
    ];

    for (const page of pages) {
      // Layer 1: JSON-LD structured data
      const jsonLdPrices = findJsonLdProducts(page.html);
      if (jsonLdPrices.length > 0) {
        allPrices.push(...jsonLdPrices.map(p => ({ ...p, sourceUrl: page.url })));
        continue;
      }

      // Layer 2: AI markdown parsing (only if price-like patterns exist)
      if (page.markdown && PRICE_PATTERN.test(page.markdown)) {
        try {
          const { text } = await generateTextWithFallback("fast", {
            system: "Extract product names and prices from this content. Return JSON array of {name, price} objects. If no products found, return empty array.",
            prompt: page.markdown.slice(0, 15000),
          });
          const jsonMatch = text?.match(/\[[\s\S]*\]/);
          if (jsonMatch) {
            const items = JSON.parse(jsonMatch[0]);
            for (const item of items) {
              const price = parseFloat(String(item.price).replace(/[^0-9.]/g, ""));
              if (!isNaN(price) && price > 0) {
                allPrices.push({ name: item.name, priceCents: Math.round(price * 100), currency: "USD", imageUrl: null, sourceUrl: page.url });
              }
            }
          }
        } catch { /* AI fallback failed, skip */ }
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
    let matched = 0;
    for (const sp of scrapedPrices) {
      const slug = extractSlug(sp.sourceUrl || "");
      const asset = assets.find(a =>
        (sp.imageUrl && a.source_url === sp.imageUrl) ||
        (slug && a.source_url?.includes(slug)) ||
        (slug && normalize(a.description || "").includes(normalize(slug))) ||
        hasWordOverlap(sp.name, a.description || "") ||
        hasWordOverlap(sp.name, a.file_name || "")
      );
      if (asset) {
        await supabase.from("assets").update({ price_cents: sp.priceCents }).eq("id", asset.id);
        console.log(`[Price Scraper] Matched: ${sp.name} -> ${asset.file_name} $${(sp.priceCents / 100).toFixed(2)}`);
        matched++;
      }
    }
    return { matched, total: scrapedPrices.length };
  } catch {
    return { matched: 0, total: 0 };
  }
}
