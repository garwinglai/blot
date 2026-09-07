/**
 * Smart Multi-Page Crawling for V4 Brand Kit
 *
 * Flow:
 * 1. Firecrawl homepage → branding + markdown + images + screenshot
 * 2. Claude analyzes → identifies business type + suggests additional pages
 * 3. Firecrawl additional pages → product pages, about, etc.
 * 4. Aggregate all content for brand analysis
 */

import { scrapeWithScreenshot, scrapeMultiplePages } from "./firecrawl";
import { generateTextWithFallback } from "@/lib/ai";
import { extractProductLinks } from "./priceScraper";

/**
 * System prompt for analyzing homepage and suggesting additional pages to crawl
 */
const PAGE_SUGGESTION_PROMPT = `You are analyzing a website's homepage content to identify the business type and suggest additional pages to crawl for brand kit extraction.

Your task:
1. Identify the BUSINESS TYPE from these categories:
   - "product": Physical products, CPG, merchandise, food/beverage brands
   - "saas": Software, apps, B2B tools, digital platforms
   - "service": Agencies, consultants, professional services
   - "ecommerce": Online stores, marketplaces (general)
   - "restaurant": Restaurants, cafes, food service
   - "fitness": Gyms, wellness, fitness products/services
   - "other": Anything that doesn't fit above

2. Suggest UP TO 3 additional pages that would provide the most value for creating ad content.
   Look for links in the markdown content to these types of pages:
   - Products/Shop pages (for product businesses)
   - About/Our Story (for brand voice and values)
   - Services/Solutions (for service businesses)
   - Features/How it works (for SaaS)
   - Menu (for restaurants)

3. Identify if this appears to be a product-centric business that would benefit from product image extraction.

IMPORTANT RULES:
- Only suggest pages that seem to EXIST based on the navigation/links in the content
- Prioritize pages that would have product images or brand storytelling
- Don't suggest generic pages like Privacy Policy, Terms, etc.
- Return absolute URLs when possible, or relative paths that can be joined with base URL

Output ONLY valid JSON:
{
  "is_product_centric": true | false,
  "confidence": "high" | "medium" | "low",
  "additional_pages": [
    { "url": "/products", "reason": "Product catalog for ad images" },
    { "url": "/about", "reason": "Brand story and values" }
  ],
  "industry_hints": "Brief description of what the business does"
}`;

/**
 * Analyze homepage markdown to determine business type and suggest additional pages
 * @param {string} markdown - Homepage markdown content
 * @param {string} baseUrl - Base URL for resolving relative links
 * @returns {Promise<object>} Page suggestions and business type
 */
async function analyzeHomepageForPages(markdown, baseUrl) {
  // Truncate markdown to avoid token limits
  const truncatedContent = markdown.slice(0, 20000);

  const userMessage = `Website URL: ${baseUrl}

Homepage content:
${truncatedContent}

Analyze this homepage and suggest additional pages to crawl for comprehensive brand extraction.`;

  try {
    const { text } = await generateTextWithFallback("fast", {
      system: PAGE_SUGGESTION_PROMPT,
      prompt: userMessage,
      maxTokens: 1024,
    });

    // Guard against null/undefined response content
    if (!text) {
      throw new Error("Empty response from Claude");
    }

    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("No JSON found in response");
    }

    return JSON.parse(jsonMatch[0]);
  } catch (error) {
    console.error("[SmartCrawl] Page analysis failed:", error.message);
    return {
      is_product_centric: false,
      confidence: "low",
      additional_pages: [],
      industry_hints: null,
    };
  }
}

/**
 * Resolve a possibly relative URL to absolute
 * @param {string} urlOrPath - URL or path to resolve
 * @param {string} baseUrl - Base URL for relative paths
 * @returns {string|null} Absolute URL or null if invalid
 */
function resolveUrl(urlOrPath, baseUrl) {
  try {
    // If it's already absolute
    if (urlOrPath.startsWith("http://") || urlOrPath.startsWith("https://")) {
      return urlOrPath;
    }

    // Resolve relative to base
    const base = new URL(baseUrl);
    return new URL(urlOrPath, base).href;
  } catch {
    return null;
  }
}

/**
 * Smart crawl a website for brand kit extraction
 * Crawls homepage with screenshot, then intelligently crawls additional pages
 *
 * @param {string} url - Website URL to crawl
 * @param {object} options - Options
 * @param {number} options.maxAdditionalPages - Max additional pages to crawl (default: 3)
 * @param {function} options.onHomepageReady - Callback fired after homepage scrape completes (before AI analysis)
 * @returns {Promise<object>} Combined crawl results
 */
export async function smartCrawlBrand(url, options = {}) {
  /**
   * ⚠️ `??` AND NOT `||`, BECAUSE ZERO IS A REAL ANSWER AND `||` THREW IT AWAY.
   * The pre-signup brand read passes `maxProductPages: 0` to skip the product
   * page round — `0 || 3` is 3, so the option was silently ignored and the
   * caller went on paying for a round trip it had explicitly opted out of.
   * Caught in a live log: "Crawled 3 product pages for prices" on a run whose
   * caller had asked for none, with the crawl at 45.5 seconds.
   */
  const maxAdditionalPages = options.maxAdditionalPages ?? 3;
  const maxProductPages = options.maxProductPages ?? 3;
  /**
   * ⚠️ THE CRAWL IS THE LONGEST SILENT STRETCH IN ONBOARDING AND THIS IS WHAT
   * BREAKS THE SILENCE. Measured at 32 to 45 seconds, during which the only
   * thing on screen was one spinning row reading "Reading your site to learn the
   * business" — the visitor cannot tell that from a hang. Each call here becomes
   * a line under that row, so the wait fills with facts about their own site
   * instead of nothing.
   *
   * ⚠️ IT MUST NEVER THROW INTO THE CRAWL. A narration bug taking down the read
   * it is narrating would be a spectacularly bad trade, hence the try/catch at
   * every call site.
   */
  const onFact = typeof options.onFact === "function" ? options.onFact : null;
  /**
   * ⚠️ KEYED, SO A COUNT CAN UPDATE IN PLACE INSTEAD OF STACKING. "Read 1 page",
   * "Read 2 pages", "Read 3 pages" as three separate lines is a log, not a
   * counter — the reader has to notice the old ones are stale. One line whose
   * number climbs is the thing that actually looks alive, and it is what the
   * accumulator in the analyze route upserts on.
   */
  const fact = (key, text, count) => {
    if (!onFact) return;
    try { onFact({ key, text, ...(typeof count === "number" ? { count } : {}) }); }
    catch { /* narration is never fatal */ }
  };
  const startTime = Date.now();

  // Step 1: Crawl homepage with full extraction (including screenshot)
  const homepageResult = await scrapeWithScreenshot(url);

  if (!homepageResult || (!homepageResult.markdown && !homepageResult.branding)) {
    throw new Error("Failed to scrape homepage");
  }

  const crawlResult = {
    homepage: {
      url,
      markdown: homepageResult.markdown,
      html: homepageResult.html || null,
      branding: homepageResult.branding,
      images: homepageResult.images || [],
      screenshot: homepageResult.screenshot || null,
      metadata: homepageResult.metadata || {},
    },
    additionalPages: [],
    pageAnalysis: null,
    scrapedUrls: [url],
    timing: {},
  };

  crawlResult.timing.homepage = Date.now() - startTime;

  // The first thing anybody learns about their own site, roughly eighteen seconds
  // in. Named rather than counted: "Homepage read" beats "1 page read", because
  // one is a milestone and the other is a progress bar with one notch.
  fact("home", "Homepage read");
  if (homepageResult.branding?.colors?.primary) fact("colors", "Brand colours picked up");
  if (homepageResult.images?.length) fact("images", "images found", homepageResult.images.length);

  // Fire callback so caller can start work (e.g. visual profile) in parallel with Steps 2-3
  if (typeof options.onHomepageReady === "function") {
    try { options.onHomepageReady(crawlResult.homepage); } catch {}
  }

  // Step 2: Analyze homepage to determine business type and additional pages
  const analysisStart = Date.now();

  const pageAnalysis = await analyzeHomepageForPages(
    homepageResult.markdown || "",
    url
  );

  crawlResult.pageAnalysis = pageAnalysis;
  crawlResult.timing.analysis = Date.now() - analysisStart;
  if (pageAnalysis.additional_pages?.length) {
    const n = Math.min(pageAnalysis.additional_pages.length, maxAdditionalPages);
    fact("more", `more ${n === 1 ? "page" : "pages"} worth reading`, n);
  }

  // Step 3: Crawl additional pages if suggested
  if (pageAnalysis.additional_pages && pageAnalysis.additional_pages.length > 0) {
    const additionalStart = Date.now();
    const pagesToCrawl = pageAnalysis.additional_pages
      .slice(0, maxAdditionalPages)
      .map((p) => resolveUrl(p.url, url))
      .filter(Boolean)
      // Don't re-crawl the homepage
      .filter((pageUrl) => pageUrl !== url && !pageUrl.endsWith(new URL(url).pathname));

    if (pagesToCrawl.length > 0) {
      const additionalResults = await scrapeMultiplePages(pagesToCrawl, {
        includeImages: pageAnalysis.is_product_centric,
        // The count climbs as each page lands, replacing the "more pages worth
        // reading" line rather than sitting under it. Twenty seconds of silence
        // becomes twenty seconds of a number going up.
        onPage: (landed, total) => fact("more", `of ${total} read`, landed),
      });

      crawlResult.additionalPages = additionalResults.map((result, i) => ({
        url: pagesToCrawl[i],
        markdown: result.markdown,
        html: result.html || null,
        images: result.images || [],
        reason: pageAnalysis.additional_pages[i]?.reason,
      }));

      crawlResult.scrapedUrls.push(...pagesToCrawl);
      const landed = additionalResults.filter((r) => r.success).length;
      if (landed) fact("more", `more ${landed === 1 ? "page" : "pages"} read`, landed);
    }

    crawlResult.timing.additionalPages = Date.now() - additionalStart;
  }

  // Step 4: Crawl individual product pages for JSON-LD prices
  if (pageAnalysis.is_product_centric) {
    const allHtmlPages = [
      crawlResult.homepage,
      ...crawlResult.additionalPages,
    ];
    const productLinks = new Set();
    for (const page of allHtmlPages) {
      for (const link of extractProductLinks(page.html, url)) {
        if (!crawlResult.scrapedUrls.includes(link)) productLinks.add(link);
      }
    }

    const productUrls = [...productLinks].slice(0, maxProductPages);
    if (productUrls.length > 0) {
      const productStart = Date.now();
      const productResults = await scrapeMultiplePages(productUrls, {
        includeImages: true,
      });
      const productPages = productResults.map((result, i) => ({
        url: productUrls[i],
        markdown: result.markdown,
        html: result.html || null,
        images: result.images || [],
        reason: "Individual product page for price extraction",
      }));
      crawlResult.additionalPages.push(...productPages);
      crawlResult.scrapedUrls.push(...productUrls);
      crawlResult.timing.productPages = Date.now() - productStart;
      console.log(`[SmartCrawl] Crawled ${productUrls.length} product pages for prices`);
    }
  }

  // Aggregate all images across all pages
  crawlResult.allImages = [
    ...(crawlResult.homepage.images || []),
    ...crawlResult.additionalPages.flatMap((p) => p.images || []),
  ];

  // Remove duplicates
  crawlResult.allImages = [...new Set(crawlResult.allImages)];

  crawlResult.timing.total = Date.now() - startTime;

  console.log(`[SmartCrawl] Crawled ${crawlResult.scrapedUrls.length} pages, found ${crawlResult.allImages.length} images`);

  return crawlResult;
}
