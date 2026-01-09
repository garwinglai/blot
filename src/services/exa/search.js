/**
 * Exa Company Search
 * Semantic search for company URLs using Exa AI
 */

import { getExaClient } from "./client";

// Domains to skip (not company sites)
const SKIP_DOMAINS = [
  "yelp.com",
  "tripadvisor.com",
  "facebook.com",
  "twitter.com",
  "linkedin.com",
  "instagram.com",
  "news.google.com",
  "medium.com",
  "wikipedia.org",
  "youtube.com",
  "tiktok.com",
  "pinterest.com",
  "reddit.com",
  "quora.com",
  "amazon.com",
  "ebay.com",
  "craigslist.org",
  "bbb.org",
  "yellowpages.com",
  "whitepages.com",
  "zoominfo.com",
  "glassdoor.com",
  "indeed.com",
];

/**
 * Filter search results to exclude non-company pages
 */
function filterCompanyResults(results) {
  return results.filter((result) => {
    if (!result.url) return false;
    try {
      const url = new URL(result.url);
      const hostname = url.hostname.toLowerCase();
      return !SKIP_DOMAINS.some((domain) => hostname.includes(domain));
    } catch {
      return false;
    }
  });
}

/**
 * Deduplicate search results by domain
 */
function deduplicateByDomain(results) {
  const seen = new Set();
  return results.filter((r) => {
    try {
      const domain = new URL(r.url).hostname.replace("www.", "");
      if (seen.has(domain)) return false;
      seen.add(domain);
      return true;
    } catch {
      return false;
    }
  });
}

/**
 * Search for companies using Exa's semantic search
 * Returns URLs only (enrichment is done by Firecrawl)
 */
export async function searchCompanyUrls({ query, count = 10 }) {
  const exa = getExaClient();

  console.log("\n" + "=".repeat(60));
  console.log("[Exa] 🔍 SEARCH PHASE");
  console.log("=".repeat(60));
  console.log(`  Query: "${query}"`);
  console.log(`  Requested: ${count} results`);

  const searchStart = Date.now();

  // Exa semantic search with company category filter
  const response = await exa.search(query, {
    type: "auto", // neural + keyword hybrid
    numResults: Math.ceil(count * 2), // overfetch for filtering
    category: "company", // focus on company pages
  });

  const searchTime = ((Date.now() - searchStart) / 1000).toFixed(1);

  if (!response.results || response.results.length === 0) {
    console.log("  ⚠️ No results returned from Exa");
    return [];
  }

  // Transform results
  let results = response.results.map((r) => ({
    url: r.url,
    title: r.title,
    score: r.score,
  }));

  // Filter and dedupe
  const filtered = filterCompanyResults(results);
  const deduped = deduplicateByDomain(filtered);
  const final = deduped.slice(0, count);

  console.log(`  ✅ Found ${response.results.length} results in ${searchTime}s`);
  console.log(`  ⏭️  After filtering: ${filtered.length} company pages`);
  console.log(`  📋 Using top ${final.length} unique domains`);

  return final;
}
