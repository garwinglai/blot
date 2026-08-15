/**
 * Firecrawl Service — the brand-kit import's page fetching.
 *
 * Both functions here are called by smartCrawl.js and nothing else. Firecrawl
 * bills 1 credit per PAGE, so each one debits the pages it actually fetched —
 * see recordScrapeUsage. A new fetch added here without one spends real money
 * silently (meterCoverage.test.js is the guard).
 */

import Firecrawl from "@mendable/firecrawl-js";
import { recordScrapeUsage } from "@/lib/billing/credits";
import { normalizeScrapedMarkdown } from "./normalizeScrapedMarkdown";

/**
 * ⚠️ LAZY, and it has to be. This was `const client = new Firecrawl({...})` at
 * module scope, and that constructor THROWS when the key is unset — so merely
 * importing this file, from anywhere, in an environment without
 * FIRECRAWL_API_KEY, blew up at load time. Nothing had to call a scrape for it
 * to happen. Adding one import of this module to the creative build path took
 * two unrelated test files down with "API key is required for the cloud API",
 * pointing at a line neither of them had any reason to execute.
 *
 * Deferring construction moves that failure to where it belongs: the call that
 * actually needs a key, which can report it against real work. Same shape as
 * services/firecrawl/client.js, which had this right already.
 */
let client = null;
function getClient() {
  if (!client) client = new Firecrawl({ apiKey: process.env.FIRECRAWL_API_KEY });
  return client;
}

/**
 * Scrape a single page with screenshot capture
 * Used by smartCrawl for homepage analysis
 * @param {string} url - URL to scrape
 * @returns {Promise<object>} Scrape result with branding, markdown, images, and screenshot
 */
export async function scrapeWithScreenshot(url) {
  try {
    const result = await getClient().scrape(url, {
      formats: ["branding", "markdown", "images", "html", "screenshot"],
    });

    if (!result) {
      throw new Error("Firecrawl returned empty result");
    }

    // One page fetched, one page billed. Awaited so the debit can't be lost to a
    // frozen serverless instance — see the note in landingPage.js. Cannot throw.
    await recordScrapeUsage({ pages: 1, via: "brand_import" });

    // Extract images from result.images (dedicated format for image detection)
    // Firecrawl's 'images' format uses advanced detection (rendered content, CSS, data attributes)
    let images = [];

    // Primary source: result.images (dedicated format)
    if (result.images && Array.isArray(result.images)) {
      images = result.images.filter(url =>
        url &&
        typeof url === 'string' &&
        url.startsWith('https://') // Ensure HTTPS for Claude Vision
      );
    }

    // Also add branding images if available
    if (result.branding?.images) {
      Object.values(result.branding.images).forEach(imgUrl => {
        if (imgUrl && typeof imgUrl === 'string' && imgUrl.startsWith('https://') && !images.includes(imgUrl)) {
          images.push(imgUrl);
        }
      });
    }

    return {
      // Normalized HERE, at the fetch, not at the read. Both functions in this
      // file are the only way a page enters the system, so cleaning at this
      // boundary means every downstream consumer — brand feedstock, voice
      // anchors, the landing-page audit — gets the same text, and none of them
      // has to know the DOM ever held anything else.
      markdown: normalizeScrapedMarkdown(result.markdown),
      html: result.html || null,
      branding: result.branding,
      images,
      // The `screenshot` format lands on result.screenshot; a screenshot *action*
      // lands on result.actions.screenshots. Read both so either shape works.
      screenshot: result.screenshot || result.actions?.screenshots?.[0] || null,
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
          const result = await getClient().scrape(url, {
            formats: options.includeImages ? ["markdown", "images", "html"] : ["markdown", "html"],
          });

          // Extract images from result.images if includeImages is true
          let images = [];
          if (options.includeImages && result.images && Array.isArray(result.images)) {
            images = result.images.filter(url =>
              url &&
              typeof url === 'string' &&
              url.startsWith('https://') // Ensure HTTPS for Claude Vision
            );
          }

          return {
            markdown: normalizeScrapedMarkdown(result?.markdown || ""),
            html: result?.html || null,
            images,
            success: true,
          };
        } catch (error) {
          console.warn(`[Firecrawl] Failed to scrape ${url}:`, error.message);
          return {
            markdown: "",
            html: null,
            images: [],
            success: false,
            error: error.message,
          };
        }
      })
    );

    // Bill only the pages that actually came back. Each url in this batch is a
    // separate Firecrawl page charge, and a batch of 3 that half-fails is not 3
    // pages of ours to pass on.
    const fetched = results.filter((r) => r.success).length;
    if (fetched > 0) await recordScrapeUsage({ pages: fetched, via: "brand_import" });

    return results;
  } catch (error) {
    console.error(`[Firecrawl] scrapeMultiplePages failed:`, error.message);
    throw new Error(`Failed to scrape multiple pages: ${error.message}`);
  }
}
