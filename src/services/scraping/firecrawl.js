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
  try {
    const result = await client.crawl(url, {
      limit: options.limit || 5,
      scrapeOptions: { formats: ["markdown", "html"] },
    });

    if (!result) {
      throw new Error("Firecrawl returned empty result");
    }

    return result;
  } catch (error) {
    console.error(`[Firecrawl] crawlWebsite failed for ${url}:`, error.message);
    throw new Error(`Failed to crawl website: ${error.message}`);
  }
}

/**
 * Scrape a single page with branding extraction
 * Uses Firecrawl's branding format for CSS-aware color/logo/font detection
 * @param {string} url - URL to scrape
 * @returns {Promise<object>} Scrape result with branding and markdown
 */
export async function scrapeWithBranding(url) {
  try {
    const result = await client.scrape(url, {
      formats: ["branding", "markdown"],
    });

    if (!result) {
      throw new Error("Firecrawl returned empty result");
    }

    return result;
  } catch (error) {
    console.error(`[Firecrawl] scrapeWithBranding failed for ${url}:`, error.message);
    throw new Error(`Failed to scrape with branding: ${error.message}`);
  }
}

/**
 * Scrape a single page with screenshot capture
 * Used by smartCrawl for homepage analysis
 * @param {string} url - URL to scrape
 * @returns {Promise<object>} Scrape result with branding, markdown, images, and screenshot
 */
export async function scrapeWithScreenshot(url) {
  try {
    const result = await client.scrape(url, {
      formats: ["branding", "markdown", "links"],
      actions: [{ type: "screenshot" }],
    });

    if (!result) {
      throw new Error("Firecrawl returned empty result");
    }

    return {
      markdown: result.markdown,
      branding: result.branding,
      images: result.links?.images || [],
      screenshot: result.screenshot || null,
      metadata: result.metadata || {},
    };
  } catch (error) {
    console.error(`[Firecrawl] scrapeWithScreenshot failed for ${url}:`, error.message);
    throw new Error(`Failed to scrape with screenshot: ${error.message}`);
  }
}

/**
 * Scrape multiple pages in parallel
 * Used by smartCrawl for additional page extraction
 * @param {string[]} urls - URLs to scrape
 * @param {object} options - Scrape options
 * @param {boolean} options.includeImages - Whether to extract image links
 * @returns {Promise<object[]>} Array of scrape results
 */
export async function scrapeMultiplePages(urls, options = {}) {
  if (!urls || urls.length === 0) {
    return [];
  }

  try {
    const results = await Promise.all(
      urls.map(async (url) => {
        try {
          const result = await client.scrape(url, {
            formats: options.includeImages ? ["markdown", "links"] : ["markdown"],
          });

          return {
            markdown: result?.markdown || "",
            images: result?.links?.images || [],
            success: true,
          };
        } catch (error) {
          console.warn(`[Firecrawl] Failed to scrape ${url}:`, error.message);
          return {
            markdown: "",
            images: [],
            success: false,
            error: error.message,
          };
        }
      })
    );

    return results;
  } catch (error) {
    console.error(`[Firecrawl] scrapeMultiplePages failed:`, error.message);
    throw new Error(`Failed to scrape multiple pages: ${error.message}`);
  }
}
