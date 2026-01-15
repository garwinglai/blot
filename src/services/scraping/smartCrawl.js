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
import { createFastModel } from "@/lib/ai/models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";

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
  const model = createFastModel();

  // Truncate markdown to avoid token limits
  const truncatedContent = markdown.slice(0, 20000);

  const userMessage = `Website URL: ${baseUrl}

Homepage content:
${truncatedContent}

Analyze this homepage and suggest additional pages to crawl for comprehensive brand extraction.`;

  try {
    const response = await model.invoke([
      new SystemMessage(PAGE_SUGGESTION_PROMPT),
      new HumanMessage(userMessage),
    ]);

    // Guard against null/undefined response content
    if (!response?.content) {
      throw new Error("Empty response from Claude");
    }

    const jsonMatch = response.content.match(/\{[\s\S]*\}/);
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
 * @returns {Promise<object>} Combined crawl results
 */
export async function smartCrawlBrand(url, options = {}) {
  const maxAdditionalPages = options.maxAdditionalPages || 3;
  const startTime = Date.now();

  console.log(`[SmartCrawl] Starting smart crawl for ${url}`);

  // Step 1: Crawl homepage with full extraction (including screenshot)
  console.log("[SmartCrawl] Step 1: Crawling homepage with screenshot...");
  const homepageResult = await scrapeWithScreenshot(url);

  if (!homepageResult || (!homepageResult.markdown && !homepageResult.branding)) {
    throw new Error("Failed to scrape homepage");
  }

  const crawlResult = {
    homepage: {
      url,
      markdown: homepageResult.markdown,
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

  // Step 2: Analyze homepage to determine business type and additional pages
  console.log("[SmartCrawl] Step 2: Analyzing homepage for business type...");
  const analysisStart = Date.now();

  const pageAnalysis = await analyzeHomepageForPages(
    homepageResult.markdown || "",
    url
  );

  crawlResult.pageAnalysis = pageAnalysis;
  crawlResult.timing.analysis = Date.now() - analysisStart;

  console.log(`[SmartCrawl] Business type: ${pageAnalysis.business_type}, Product-centric: ${pageAnalysis.is_product_centric}`);

  // Step 3: Crawl additional pages if suggested
  if (pageAnalysis.additional_pages && pageAnalysis.additional_pages.length > 0) {
    console.log(`[SmartCrawl] Step 3: Crawling ${Math.min(pageAnalysis.additional_pages.length, maxAdditionalPages)} additional pages...`);

    const additionalStart = Date.now();
    const pagesToCrawl = pageAnalysis.additional_pages
      .slice(0, maxAdditionalPages)
      .map((p) => resolveUrl(p.url, url))
      .filter(Boolean)
      // Don't re-crawl the homepage
      .filter((pageUrl) => pageUrl !== url && !pageUrl.endsWith(new URL(url).pathname));

    if (pagesToCrawl.length > 0) {
      console.log(`[SmartCrawl] Crawling pages: ${pagesToCrawl.join(", ")}`);

      const additionalResults = await scrapeMultiplePages(pagesToCrawl, {
        includeImages: pageAnalysis.is_product_centric,
      });

      crawlResult.additionalPages = additionalResults.map((result, i) => ({
        url: pagesToCrawl[i],
        markdown: result.markdown,
        images: result.images || [],
        reason: pageAnalysis.additional_pages[i]?.reason,
      }));

      crawlResult.scrapedUrls.push(...pagesToCrawl);
    }

    crawlResult.timing.additionalPages = Date.now() - additionalStart;
  }

  // Aggregate all images across all pages
  crawlResult.allImages = [
    ...(crawlResult.homepage.images || []),
    ...crawlResult.additionalPages.flatMap((p) => p.images || []),
  ];

  // Remove duplicates
  crawlResult.allImages = [...new Set(crawlResult.allImages)];

  crawlResult.timing.total = Date.now() - startTime;

  console.log(`[SmartCrawl] Complete. Crawled ${crawlResult.scrapedUrls.length} pages, found ${crawlResult.allImages.length} images in ${crawlResult.timing.total}ms`);

  return crawlResult;
}
