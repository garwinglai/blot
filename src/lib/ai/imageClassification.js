/**
 * Image Classification with Claude Vision
 * Analyzes images from website scrapes to identify product images
 */

import { ChatAnthropic } from "@langchain/anthropic";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { safeJsonArrayParse } from "../ads/pipeline/utils/jsonParser";

/**
 * Create a vision-capable model (Claude Sonnet 4)
 * Sonnet has good vision capabilities at reasonable cost
 */
function createVisionModel() {
  return new ChatAnthropic({
    modelName: "claude-sonnet-4-20250514",
    temperature: 0.3,
    maxTokens: 2048,
    anthropicApiKey: process.env.ANTHROPIC_API_KEY,
  });
}

/**
 * System prompt for image classification
 */
const IMAGE_CLASSIFICATION_PROMPT = `You are analyzing website images to identify valuable brand assets for ad creation.

For each image provided, classify it into ONE category:
- "product": Physical product shots, merchandise, items for sale, packaged goods
- "screenshot": App/software UI, dashboard views, SaaS interfaces, mobile app screens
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
- Prioritize product shots and lifestyle images with actual products visible
- Be conservative - only mark as "product" if you can clearly see a product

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
 * Pre-filter images by checking their URLs and doing HEAD requests
 * Removes likely icons, favicons, and tiny images before sending to Claude
 * Also extracts dimension info for resolution scoring
 * @param {string[]} imageUrls - Array of image URLs from Firecrawl
 * @returns {Promise<object[]>} Filtered image objects with url and metadata
 */
async function filterImagesBySize(imageUrls) {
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
        const timeout = setTimeout(() => controller.abort(), 5000);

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

        // Skip very small files (< 10KB likely icons)
        if (contentLength > 0 && contentLength < 10000) {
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
 * Classify images using Claude Vision
 * @param {string[]} imageUrls - Array of image URLs from Firecrawl
 * @param {Object} businessContext - Context about the business
 * @param {string} businessContext.business_name - Business name
 * @param {string} businessContext.industry - Industry
 * @param {number} businessContext.maxImages - Max images to return (default: 5, V4 uses 10)
 * @returns {Promise<Object>} Classification results with images array and photography_style
 */
export async function classifyImages(imageUrls, businessContext = {}) {
  if (!imageUrls || imageUrls.length === 0) {
    return { images: [], photography_style: null };
  }

  const maxImages = businessContext.maxImages || 5;

  console.log(`[ImageClassification] Starting with ${imageUrls.length} images`);

  // Pre-filter by size/type - now returns objects with metadata
  const filteredImages = await filterImagesBySize(imageUrls);
  console.log(`[ImageClassification] After filtering: ${filteredImages.length} images`);

  if (filteredImages.length === 0) {
    return { images: [], photography_style: null };
  }

  // Limit to top 15 images for cost efficiency
  const imagesToAnalyze = filteredImages.slice(0, 15);
  console.log(`[ImageClassification] Analyzing ${imagesToAnalyze.length} images with Claude Vision`);

  try {
    const model = createVisionModel();

    // Build multi-modal message with image URLs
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

    // Add image URLs (Claude Vision can fetch from URLs directly)
    for (let i = 0; i < imagesToAnalyze.length; i++) {
      contentParts.push({
        type: "text",
        text: `Image ${i}:`,
      });
      contentParts.push({
        type: "image_url",
        image_url: { url: imagesToAnalyze[i].url },
      });
    }

    const response = await model.invoke([
      new SystemMessage(IMAGE_CLASSIFICATION_PROMPT),
      new HumanMessage({ content: contentParts }),
    ]);

    // Use robust JSON array parser that handles nested objects correctly
    const classifications = safeJsonArrayParse(
      response.content,
      [],
      "Image classification"
    );

    if (classifications.length === 0) {
      console.log("[ImageClassification] No images classified");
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

    // Sort by relevance and take top N (default 5, V4 uses 10)
    const topImages = imagesWithUrls
      .sort((a, b) => (b.relevance || 0) - (a.relevance || 0))
      .slice(0, maxImages);

    // Determine dominant photography style
    const styles = topImages
      .filter((c) => c.photography_style)
      .map((c) => c.photography_style);
    const photographyStyle = getMostFrequent(styles);

    console.log(`[ImageClassification] Found ${topImages.length} valid images, style: ${photographyStyle}`);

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
