/**
 * Exa Company Search
 * Semantic search for company URLs using Exa AI
 */

import { getExaClient } from "./client";

// Domains to skip (directories, social, job sites - not company homepages)
// Note: excludeDomains not supported with category:"company", so we filter manually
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
 * Filter out non-company domains
 */
function filterSkipDomains(results) {
  return results.filter((r) => {
    try {
      const hostname = new URL(r.url).hostname.toLowerCase();
      return !SKIP_DOMAINS.some((d) => hostname.includes(d));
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

  // Request more to account for filtering/dedup
  const requestCount = Math.ceil(count * 1.5);

  const response = await exa.search(query, {
    type: "auto",
    numResults: requestCount,
    category: "company",
    useAutoprompt: true,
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

  const filtered = filterSkipDomains(results);
  const deduped = deduplicateByDomain(filtered);
  return deduped.slice(0, count);
}
