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
  "business_type": "product" | "saas" | "service" | "ecommerce" | "restaurant" | "fitness" | "other",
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
      business_type: "other",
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
  const maxAdditionalPages = options.maxAdditionalPages || 3;
  const maxProductPages = options.maxProductPages || 3;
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
      });

      crawlResult.additionalPages = additionalResults.map((result, i) => ({
        url: pagesToCrawl[i],
        markdown: result.markdown,
        html: result.html || null,
        images: result.images || [],
        reason: pageAnalysis.additional_pages[i]?.reason,
      }));

      crawlResult.scrapedUrls.push(...pagesToCrawl);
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
