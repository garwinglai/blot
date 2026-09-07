/**
 * Firecrawl Service — the brand-kit import's page fetching.
 *
 * Firecrawl bills 1 credit per PAGE, so each function here debits the pages it
 * actually fetched — see recordScrapeUsage. A new fetch added here without one
 * spends real money silently (meterCoverage.test.js is the guard, and it matches
 * on function NAMES, so a new wrapper has to be added to its pattern too).
 *
 * ⚠️ `scrapePage` HAS A CALLER OUTSIDE smartCrawl NOW, WHICH IS WHY THE FORMATS
 * ARE AN ARGUMENT. readBusinessIdentity reads one page to answer "is this your
 * website?" on a screen a stranger is watching, and it wants a name and a
 * sentence — not a rendered screenshot. Every format is wall clock; see the note
 * on scrapePage before adding one to the default set.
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
 * Scrape a single page, asking for only the formats the caller will actually read.
 *
 * ⚠️ EVERY FORMAT IS TIME, AND `screenshot` IS MOST OF IT. Firecrawl has to fully
 * render the page and photograph it, which is the difference between a fetch that
 * returns in a couple of seconds and one that returns in ten. `images` is the
 * second most expensive: it is the "advanced detection" pass over rendered
 * content, CSS and data attributes, not a cheap read of the markup.
 *
 * That mattered the moment a second caller appeared. smartCrawl wants everything
 * — it is building a brand kit and the screenshot feeds the vision call.
 * readBusinessIdentity wants a name and a sentence, and was paying for a rendered
 * photograph, an image sweep and a cleaned HTML document to get them, on the ONE
 * screen a stranger sits and watches. See the note there.
 *
 * @param {string} url - URL to scrape
 * @param {object} [opts]
 * @param {boolean} [opts.screenshot=true] - capture a viewport screenshot
 * @param {boolean} [opts.images=true]     - run image detection
 * @param {boolean} [opts.html=true]       - return the cleaned HTML document
 * @returns {Promise<object>} Scrape result with branding, markdown, images, and screenshot
 */
export async function scrapePage(url, { screenshot = true, images = true, html = true } = {}) {
  try {
    const formats = ["branding", "markdown"];
    if (html) formats.push("html");
    if (images) formats.push("images");
    if (screenshot) formats.push("screenshot");

    const startedAt = Date.now();
    const result = await getClient().scrape(url, { formats });
    console.log(`[Firecrawl] scrape ${formats.join("+")} took ${Date.now() - startedAt}ms for ${url}`);

    if (!result) {
      throw new Error("Firecrawl returned empty result");
    }

    // One page fetched, one page billed. Awaited so the debit can't be lost to a
    // frozen serverless instance — see the note in landingPage.js. Cannot throw.
    await recordScrapeUsage({ pages: 1, via: "brand_import" });

    // Extract images from result.images (dedicated format for image detection)
    // Firecrawl's 'images' format uses advanced detection (rendered content, CSS, data attributes)
    let found = [];

    // Primary source: result.images (dedicated format)
    if (result.images && Array.isArray(result.images)) {
      found = result.images.filter(url =>
        url &&
        typeof url === 'string' &&
        url.startsWith('https://') // Ensure HTTPS for Claude Vision
      );
    }

    // Also add branding images if available
    if (result.branding?.images) {
      Object.values(result.branding.images).forEach(imgUrl => {
        if (imgUrl && typeof imgUrl === 'string' && imgUrl.startsWith('https://') && !found.includes(imgUrl)) {
          found.push(imgUrl);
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
      images: found,
      // The `screenshot` format lands on result.screenshot; a screenshot *action*
      // lands on result.actions.screenshots. Read both so either shape works.
      screenshot: result.screenshot || result.actions?.screenshots?.[0] || null,
      metadata: result.metadata || {},
    };
  } catch (error) {
    console.error(`[Firecrawl] scrapePage failed for ${url}:`, error.message);
    throw new Error(`Failed to scrape page: ${error.message}`);
  }
}

/**
 * The full-fat read: branding, text, markup, images and a screenshot.
 * Used by smartCrawl for homepage analysis, where every one of those is consumed.
 * @param {string} url - URL to scrape
 * @returns {Promise<object>} Scrape result with branding, markdown, images, and screenshot
 */
export function scrapeWithScreenshot(url) {
  return scrapePage(url);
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

  /**
   * ⚠️ THIS IS THE ONLY PLACE THE CRAWL CAN REPORT MID-FLIGHT, AND WITHOUT IT
   * THE CHECKLIST GOES SILENT FOR TWENTY SECONDS. These pages are fetched
   * concurrently and awaited as one, so from the outside the whole batch is a
   * single event that fires when the SLOWEST page lands. The visitor watches
   * "Read 3 more pages" appear out of nothing after a long nothing, which is
   * exactly the dead air the sub-list was built to remove.
   *
   * Each page resolving is a real thing that really happened, so counting them
   * as they arrive is narration rather than decoration — which is the bar,
   * because this reader checks numbers against their own site.
   *
   * ⚠️ NARRATION MUST NEVER FAIL THE FETCH IT NARRATES, hence the try/catch.
   */
  const onPage = typeof options.onPage === "function" ? options.onPage : null;
  let landed = 0;
  const report = () => {
    landed += 1;
    if (onPage) { try { onPage(landed, urls.length); } catch { /* never fatal */ } }
  };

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

          report();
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
