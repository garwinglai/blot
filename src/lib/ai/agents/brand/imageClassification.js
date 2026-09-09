/**
 * Image Classification with Claude Vision
 * Analyzes images from website scrapes to identify product images
 */

import { generateTextWithFallback } from "../../core";
import { safeJsonArrayParse } from "@/lib/utils/jsonParser";
import { resolveBusinessType } from "../blot/creativePhase/generation/businessTypeRegisters";

/**
 * System prompt for image classification
 */
const IMAGE_CLASSIFICATION_PROMPT = `You are analyzing website images to identify valuable brand assets for ad creation.

For each image provided, classify it into ONE category:
- "product": Physical product shots, merchandise, items for sale, packaged goods
- "screenshot": App/software UI, dashboard views, SaaS interfaces, mobile app screens
- "people": A REAL, IDENTIFIABLE PERSON connected to this business — the owner, the practitioner, the team, someone at work in their own premises. A recognisable face or a person clearly depicted as belonging to the business. Use this even when a product is also in frame: who is in the picture is the more useful fact.
- "hero": Large lifestyle/banner images featuring people using products or in branded environments
- "lifestyle": Environmental product shots, products in real-world contexts, staged scenes
- "decorative": Icons, patterns, decorative graphics, abstract shapes (SKIP these)
- "stock": Generic stock photos, obvious staged corporate photos (SKIP these)
- "logo": Brand logos, wordmarks, company icons (SKIP these - handled separately)

Also assess:
- quality: "high" | "medium" | "low" (based on resolution, composition, professional appearance)
- relevance: 1-10 (how important is this image for representing the brand)

For product/lifestyle images, detect the photography_style:
- "studio": Clean white/solid background, product isolated, professional lighting
- "lifestyle": Product actively being used, natural environment
- "in-context": Product shown in setting (on desk, in kitchen, etc.) but not being used
- "flat-lay": Top-down view, styled flat arrangement of products
- "editorial": Magazine-style professional photoshoot

Provide a brief description of what's in each image (10-20 words).

CRITICAL RULES:
- SKIP any images that are icons, logos, decorative elements, or generic stock photos
- SKIP tiny images or low-quality images
- "people" beats "hero" and "lifestyle" when a real person is identifiable. A service business advertises the person doing the work, and until this category existed there was no way to find that photo — so an ad that needed a practitioner had to invent one.
- A crowd, a passer-by, or an obvious stock model is NOT "people". This category means someone the business could point at and say "that is us".
- Social media content (TikTok/Instagram embeds with UI elements) should be marked as "decorative" to skip them
__WHAT_THIS_BUSINESS_SELLS__

Output valid JSON array only. Use the image index (0-based) to identify each image:
[
  {
    "index": 0,
    "category": "product",
    "quality": "high",
    "relevance": 9,
    "photography_style": "studio",
    "description": "White running shoes on clean white background with soft shadows"
  }
]

IMPORTANT: Use "index" (0, 1, 2, etc.) to identify images based on the order they were provided.

If no images are worth keeping, return an empty array: []`;

/**
 * The rules that only make sense for a business shipping objects.
 *
 * ⚠️ THESE USED TO BE UNCONDITIONAL AND THEY WON EVERY ARGUMENT. Four of them —
 * "prioritize product shots", "be conservative", "look for ACTUAL PHYSICAL PRODUCTS",
 * "not just lifestyle scenes" — sat in CRITICAL RULES for every business on earth, and
 * the software guidance was APPENDED after them. This repo already knows how that ends:
 * a rule stated earlier and more specifically beats one appended later, the same lesson
 * the art-director registers keep relearning. Measured 2026-09-09: the software rules
 * were in the prompt and a real SaaS site still classified to an empty array, twice,
 * losing every picture the business had.
 *
 * The two blocks are now mutually exclusive, so neither has to out-argue the other.
 */
const PHYSICAL_COMMERCE_RULES = `- Prioritize product shots and lifestyle images with actual products visible
- Be conservative - only mark as "product" if you can clearly see a product
- Look for ACTUAL PHYSICAL PRODUCTS in the image, not just lifestyle scenes
- A product image should show the item clearly enough to identify what's being sold
- Lifestyle images with products visible but not focal should be marked as "lifestyle", not "product"`;

/**
 * ⚠️ USED ONLY FOR A SOFTWARE BUSINESS, and it exists because every rule it replaces
 * was written for physical commerce. "Look for ACTUAL PHYSICAL PRODUCTS", "only mark as
 * product if you can clearly see a product", "prioritize product shots" — a SaaS has none
 * of those, so the model dutifully classified its whole site as lifestyle and decorative.
 *
 * Measured 2026-09-09: "screenshot" had been assigned ZERO times across the entire
 * database, against 198 "lifestyle". A SaaS therefore reached the ad path with nothing
 * real attached, which is why its ads invented every interface they drew.
 *
 * ⚠️ AND A SCREENSHOT IS NOT THE ONLY ANSWER. Measured live 2026-09-09 against three real
 * software sites: two led with their interface, and the third's homepage carried forty
 * pictures of work the product had MADE for other businesses — a coffee ad, a skincare ad,
 * a dentist ad — and the model returned an empty array, reading them as other people's
 * products. For a product whose whole proof is its output, that gallery is the product
 * shot. Owner's read, same day: "those generated ad creative images are good images to use
 * on an ad, they show the results of what blot can do".
 *
 * ⚠️ AND THE FLOOR IS GENEROSITY, because the cost is asymmetric. A software site offers
 * far fewer usable pictures than a shop does, and an empty answer sends the business to the
 * ad path with nothing, where every interface then gets invented. One mediocre real picture
 * beats that every time.
 *
 * Written positively on purpose: it says what a software product shot IS, rather than
 * telling the model to ignore the rules above, which reliably summons the thing named.
 */
const SOFTWARE_CLASSIFICATION_RULES = `THIS BUSINESS SELLS SOFTWARE. Its product is a screen, so read the images that way:
- A picture of the interface IS the product shot. Dashboards, app screens, editors, reports, a phone or laptop with the product on it — these are the equivalent of a packaged good on a white background, and they are the most valuable images on the page.
- Use "screenshot" for them, and rate their relevance the way you would rate a clean product shot: 8-10 when the interface is legible and clearly this company's own.
- A device mockup counts. A screenshot inside a drawn phone frame, a browser chrome, or a floating panel is still the product being shown.
- Marketing hero art with the interface in it is "screenshot", not "hero". What the reader is being sold is the screen.
- A picture of what the product MAKES is a product shot too, and it is often the strongest one on the page. Software that produces something a customer can see — a design, an ad, a video, a report, a finished page, a chart — proves itself with the finished piece rather than the screen that made it. Mark those "product" and rate them 8-10. A gallery of them is a gallery of results, not decoration.
- The made thing counts even when it carries another company's name on it. A sample gallery is this business showing its own work, the same way a print shop photographs the posters it printed. What it demonstrates is this product's output.
- Skip it only when the same rules above would skip anything: an icon, a logo, a decorative pattern, an abstract 3D render with no real interface in it, or a generic stock photo of a laptop showing someone else's software.
- A real person from the company is still "people". That rule is unchanged.
- BE GENEROUS HERE. A software site has far fewer usable pictures than a shop does, so keep anything real that shows the product, its output, or the company. Returning nothing leaves this business with no picture at all and every ad it runs has to invent one.`;

/**
 * Pre-filter images by checking their URLs and doing HEAD requests
 * Removes likely icons, favicons, and tiny images before sending to Claude
 * Also extracts dimension info for resolution scoring
 * @param {string[]} imageUrls - Array of image URLs from Firecrawl
 * @returns {Promise<object[]>} Filtered image objects with url and metadata
 */
export async function filterImagesBySize(imageUrls) {
  if (!imageUrls || imageUrls.length === 0) {
    return [];
  }

  // URL-based filters (fast, no network)
  const urlFiltered = imageUrls.filter((url) => {
    const lowerUrl = url.toLowerCase();

    // Skip common icon/small image patterns
    if (
      lowerUrl.includes("favicon") ||
      lowerUrl.includes("icon") ||
      lowerUrl.includes("logo") ||
      lowerUrl.includes("sprite") ||
      lowerUrl.includes("pixel") ||
      lowerUrl.includes("tracking") ||
      lowerUrl.includes("badge") ||
      lowerUrl.includes("button")
    ) {
      return false;
    }

    // Skip SVG (usually icons/logos)
    if (lowerUrl.endsWith(".svg")) {
      return false;
    }

    // Skip tiny dimension hints in URL
    if (/[-_x](?:16|24|32|48|64|72|96|128)(?:px)?[-_x.]/.test(lowerUrl)) {
      return false;
    }

    return true;
  });

  // HEAD request filtering (check content-length and gather metadata)
  const results = await Promise.allSettled(
    urlFiltered.map(async (url) => {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3000);

        const response = await fetch(url, {
          method: "HEAD",
          signal: controller.signal,
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; Blot.dev/1.0)",
          },
        });

        clearTimeout(timeout);

        const contentType = response.headers.get("content-type") || "";
        const contentLength = parseInt(response.headers.get("content-length") || "0", 10);

        // Skip non-images
        if (!contentType.startsWith("image/")) {
          return null;
        }

        // Skip SVG
        if (contentType.includes("svg")) {
          return null;
        }

        // Skip very small files (< 3KB likely icons)
        if (contentLength > 0 && contentLength < 3000) {
          return null;
        }

        // Skip very large files (> 10MB)
        if (contentLength > 10 * 1024 * 1024) {
          return null;
        }

        return {
          url,
          contentType,
          contentLength,
        };
      } catch {
        // If HEAD fails, still include it - might work for GET
        return { url, contentType: null, contentLength: 0 };
      }
    })
  );

  return results
    .filter((r) => r.status === "fulfilled" && r.value)
    .map((r) => r.value);
}

/**
 * Calculate resolution score based on image dimensions
 * Score 0-100 where 100 = 2000px+ on longest side
 * @param {number} width - Image width
 * @param {number} height - Image height
 * @returns {number} Resolution score 0-100
 */
export function calculateResolutionScore(width, height) {
  if (!width || !height) return 0;

  const longestSide = Math.max(width, height);

  // Score mapping:
  // < 200px = 0-10 (too small)
  // 200-500px = 10-30 (small, thumbnails)
  // 500-1000px = 30-60 (medium, usable)
  // 1000-1500px = 60-80 (good)
  // 1500-2000px = 80-95 (great)
  // 2000px+ = 95-100 (excellent)

  if (longestSide < 200) {
    return Math.round((longestSide / 200) * 10);
  } else if (longestSide < 500) {
    return Math.round(10 + ((longestSide - 200) / 300) * 20);
  } else if (longestSide < 1000) {
    return Math.round(30 + ((longestSide - 500) / 500) * 30);
  } else if (longestSide < 1500) {
    return Math.round(60 + ((longestSide - 1000) / 500) * 20);
  } else if (longestSide < 2000) {
    return Math.round(80 + ((longestSide - 1500) / 500) * 15);
  } else {
    return Math.min(100, 95 + Math.round((longestSide - 2000) / 1000) * 5);
  }
}

/**
 * Get the most frequent value from an array
 * @param {string[]} arr - Array of values
 * @returns {string|null} Most frequent value or null if empty
 */
function getMostFrequent(arr) {
  if (!arr || arr.length === 0) return null;

  const counts = {};
  arr.forEach((val) => {
    counts[val] = (counts[val] || 0) + 1;
  });

  let maxCount = 0;
  let maxVal = null;
  for (const [val, count] of Object.entries(counts)) {
    if (count > maxCount) {
      maxCount = count;
      maxVal = val;
    }
  }

  return maxVal;
}

/**
 * Score an image URL based on how likely it is to be a product image.
 * Higher scores = more likely to be actual products.
 *
 * ⚠️⚠️ THIS RANKED SOFTWARE OUT OF THE RUNNING BEFORE THE VISION CALL EVER SAW IT.
 *
 * Only the top N scored images are sent to Claude, so this function decides what can be
 * classified at all. Every rule in it was written for physical commerce: it rewards
 * /product, /shop, /collection and the Shopify CDN, and it PENALISES /hero and /banner by
 * 30 each — which is precisely where a SaaS puts the screenshot of its own interface. A
 * dashboard at /images/dashboard-hero.png scored 20 against a baseline of 50 and sank.
 *
 * Measured 2026-09-09: across every image in the database the "screenshot" category has
 * been assigned ZERO times, against 198 lifestyle. The prompt has always had the category
 * and never got a candidate worth spending it on.
 *
 * @param {string} url - Image URL to score
 * @param {boolean} [isSoftware] — the business sells software, so its product IS a screen
 * @returns {number} Score 0-100
 */
function scoreImageUrlForProducts(url, isSoftware = false) {
  const lowerUrl = url.toLowerCase();
  let score = 50; // baseline

  /**
   * For a software business the whole scale inverts. A screenshot IS the product shot, and
   * the hero band is where it lives — so the penalties below are not applied and the words
   * a SaaS actually names its assets with are what earn a place in the vision call.
   */
  if (isSoftware) {
    for (const [needle, points] of [
      ["screenshot", 45], ["dashboard", 45], ["/app", 35], ["-app", 25],
      ["interface", 35], ["/ui", 30], ["-ui", 20], ["preview", 25],
      ["feature", 25], ["/hero", 20], ["product-shot", 30], ["mockup", 25],
    ]) {
      if (lowerUrl.includes(needle)) score += points;
    }
    // Social and video are junk for every business type; the physical-commerce rules below
    // are not, so software skips straight past them.
    for (const junk of ["tiktok", "instagram", "facebook", "youtube", "/video", "embedsocial.com"]) {
      if (lowerUrl.includes(junk)) score -= 60;
    }
    return Math.max(0, Math.min(100, score));
  }

  // HIGH PRIORITY: Shopify CDN product images (+40-50)
  if (lowerUrl.includes('cdn.shopify.com') || lowerUrl.includes('cdn/shop')) {
    score += 50;
  }

  // HIGH PRIORITY: Strong product indicators (+30-40)
  if (lowerUrl.includes('/product')) score += 40;
  if (lowerUrl.includes('/shop')) score += 35;
  if (lowerUrl.includes('/collection')) score += 35;
  if (lowerUrl.includes('/item')) score += 30;
  if (lowerUrl.includes('/merchandise')) score += 30;

  // MEDIUM PRIORITY: Likely product indicators (+10-20)
  if (lowerUrl.match(/\d+x\d+\.(jpg|png|webp)/)) score += 15; // Sized images
  if (lowerUrl.includes('_product_')) score += 15;
  if (lowerUrl.includes('product-')) score += 15;

  // LOW PRIORITY: Red flags for non-products (-40 to -70)
  if (lowerUrl.includes('embedsocial.com')) score -= 70; // Social media embeds
  if (lowerUrl.includes('cloudfront.net')) score -= 60; // Often social CDN
  if (lowerUrl.includes('tiktok')) score -= 60;
  if (lowerUrl.includes('instagram')) score -= 60;
  if (lowerUrl.includes('facebook')) score -= 60;
  if (lowerUrl.includes('youtube')) score -= 60;
  if (lowerUrl.includes('/video')) score -= 50;
  if (lowerUrl.includes('/hero')) score -= 30;
  if (lowerUrl.includes('/banner')) score -= 30;
  if (lowerUrl.includes('/social')) score -= 40;
  if (lowerUrl.includes('slideshow')) score -= 30;
  if (lowerUrl.includes('carousel')) score -= 20;

  return Math.max(0, Math.min(100, score));
}

/**
 * Classify images using Claude Vision
 * @param {string[]} imageUrls - Array of image URLs from Firecrawl
 * @param {Object} businessContext - Context about the business
 * @param {string} businessContext.business_name - Business name
 * @param {string} businessContext.industry - Industry
 * @param {number} businessContext.maxImages - Max images to return (default: 5, V4 uses 10)
 * @returns {Promise<Object>} Classification results with images array and photography_style
 */
export async function classifyImages(imageUrls, businessContext = {}, prefilteredImages = null) {
  if (!imageUrls || imageUrls.length === 0) {
    return { images: [], photography_style: null };
  }

  const maxImages = businessContext.maxImages || 5;

  // Use pre-filtered images if provided, otherwise filter now
  const filteredImages = prefilteredImages || await filterImagesBySize(imageUrls);

  if (filteredImages.length === 0) {
    return { images: [], photography_style: null };
  }

  // Score and sort images by product likelihood
  // ⚠️ THE BUSINESS TYPE HAS ALWAYS BEEN AVAILABLE HERE and was never used. The industry
  // reaches the vision prompt as a line of text, while the ranking that decides WHICH images
  // the vision call ever sees was hardcoded to physical commerce.
  const isSoftware = ["saas", "app"].includes(resolveBusinessType({
    industry: businessContext.industry,
    description: businessContext.description,
  }));
  const scoredImages = filteredImages.map(img => ({
    ...img,
    productScore: scoreImageUrlForProducts(img.url, isSoftware)
  }));

  // Sort by product score (highest first)
  scoredImages.sort((a, b) => b.productScore - a.productScore);

  // Take top 20 images for analysis (more candidates = better product coverage)
  const imagesToAnalyze = scoredImages.slice(0, 20);

  try {
    // Build multi-modal message content
    const contentParts = [
      {
        type: "text",
        text: `Business: ${businessContext.business_name || "Unknown"}
Industry: ${businessContext.industry || "Unknown"}

Analyze these ${imagesToAnalyze.length} images (numbered 0 to ${imagesToAnalyze.length - 1}) and classify them for use in ad creation.
Use the "index" field (0, 1, 2, etc.) to identify which image you're classifying.
Return ONLY valid JSON array.`,
      },
    ];

    // Add image URLs
    for (let i = 0; i < imagesToAnalyze.length; i++) {
      contentParts.push({ type: "text", text: `Image ${i}:` });
      contentParts.push({ type: "image", image: imagesToAnalyze[i].url });
    }

    const { text: responseText } = await generateTextWithFallback("vision", {
      // ⚠️ SUBSTITUTED, NOT APPENDED. Concatenating left the physical-commerce rules in
      // place above the software ones, and the earlier, more specific rules won.
      system: IMAGE_CLASSIFICATION_PROMPT.replace(
        "__WHAT_THIS_BUSINESS_SELLS__",
        isSoftware ? SOFTWARE_CLASSIFICATION_RULES : PHYSICAL_COMMERCE_RULES,
      ),
      messages: [{ role: "user", content: contentParts }],
      temperature: 0.3,
      maxTokens: 2048,
    });

    // Use robust JSON array parser that handles nested objects correctly
    const classifications = safeJsonArrayParse(
      responseText,
      [],
      "Image classification"
    );

    if (classifications.length === 0) {
      console.log("[ImageClassification] No images classified by Claude Vision");
      return { images: [], photography_style: null };
    }

    // Filter out decorative/stock/logo categories
    const validImages = classifications.filter(
      (c) => !["decorative", "stock", "logo"].includes(c.category)
    );

    // Map indices back to URLs and include metadata
    const imagesWithUrls = validImages.map((c) => {
      const index = typeof c.index === "number" ? c.index : parseInt(c.index, 10);
      const imageData = imagesToAnalyze[index];
      return {
        ...c,
        url: imageData?.url || null,
        contentType: imageData?.contentType,
        contentLength: imageData?.contentLength,
      };
    }).filter((c) => c.url); // Remove any with invalid indices

    // Sort by relevance and take top N (default 5)
    const topImages = imagesWithUrls
      .sort((a, b) => (b.relevance || 0) - (a.relevance || 0))
      .slice(0, maxImages);

    // Determine dominant photography style
    const styles = topImages
      .filter((c) => c.photography_style)
      .map((c) => c.photography_style);
    const photographyStyle = getMostFrequent(styles);

    console.log(`[ImageClassification] Saved ${topImages.length} images (${imageUrls.length} scraped → ${filteredImages.length} filtered → ${imagesToAnalyze.length} analyzed)`);

    return {
      images: topImages,
      photography_style: photographyStyle,
    };
  } catch (error) {
    console.error("[ImageClassification] Error:", error.message);
    return { images: [], photography_style: null };
  }
}

/**
 * Simple helper to check if we found usable product images
 * @param {Object} classificationResult - Result from classifyImages
 * @returns {boolean} True if we have product/hero/lifestyle images
 */
export function hasProductImages(classificationResult) {
  if (!classificationResult?.images?.length) return false;

  return classificationResult.images.some((img) =>
    ["product", "hero", "lifestyle", "screenshot"].includes(img.category)
  );
}
