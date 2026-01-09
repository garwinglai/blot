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

  // Request slightly more to account for filtering/dedup (~30% buffer)
  const requestCount = Math.ceil(count * 1.3);

  const response = await exa.search(query, {
    type: "auto",
    numResults: requestCount,
    category: "company",
  });

  if (!response.results || response.results.length === 0) {
    return [];
  }

  // Transform, filter, and dedupe
  const results = response.results.map((r) => ({
    url: r.url,
    title: r.title,
    score: r.score,
  }));

  const filtered = filterCompanyResults(results);
  const deduped = deduplicateByDomain(filtered);

  return deduped.slice(0, count);
}
