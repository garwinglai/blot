/**
 * Firecrawl Service - Website crawling and scraping
 */

import Firecrawl from "@mendable/firecrawl-js";

const client = new Firecrawl({ apiKey: process.env.FIRECRAWL_API_KEY });

/**
 * Crawl a website and return content from multiple pages
 * @param {string} url - Starting URL to crawl
 * @param {object} options - Crawl options
 * @param {number} options.limit - Max pages to crawl (default: 5)
 * @returns {Promise<object>} Crawl result with markdown and HTML content
 */
export async function crawlWebsite(url, options = {}) {
  const result = await client.crawlUrl(url, {
    limit: options.limit || 5,
    scrapeOptions: { formats: ["markdown", "html"] },
  });
  return result;
}
