/**
 * AI Functions for Brand Analysis
 * Extracts comprehensive brand profile from crawled website content
 */

import { createFastModel } from "./models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { ANALYSIS_SYSTEM_PROMPT } from "./analysisPrompts";
import { extractColorHints } from "./colorAnalysis";
import { parseJsonFromResponse } from "../ads/pipeline/utils/jsonParser";

// Re-export logoExtraction for backwards compatibility
export { extractLogoUrl } from "./logoExtraction";

/**
 * Combine content from multiple crawled pages
 */
function combinePageContent(crawlData) {
  const pages = crawlData.data || [];

  if (!Array.isArray(pages) || pages.length === 0) {
    return {
      content: crawlData.data?.markdown || "",
      metadata: crawlData.data?.metadata || {},
      pageCount: 1,
    };
  }

  const contentParts = [];
  let primaryMetadata = {};
  let colorHints = "";

  for (const page of pages) {
    const markdown = page.markdown || "";
    const html = page.html || "";
    const metadata = page.metadata || {};

    if (Object.keys(primaryMetadata).length === 0) {
      primaryMetadata = metadata;
      colorHints = extractColorHints(html);
    }

    if (markdown.trim()) {
      contentParts.push(`--- Page: ${metadata.sourceURL || "unknown"} ---\n${markdown}`);
    }
  }

  return {
    content: contentParts.join("\n\n") + colorHints,
    metadata: primaryMetadata,
    pageCount: pages.length,
  };
}

/**
 * Analyze crawled website content to extract comprehensive brand profile
 * @param {object} crawlData - Data from Firecrawl crawl
 * @returns {Promise<object>} Extracted brand profile
 */
export async function analyzeBrandFromContent(crawlData) {
  const model = createFastModel();
  const { content, metadata, pageCount } = combinePageContent(crawlData);

  // SCRAPE-5: Content truncation with warning
  const MAX_CONTENT_LENGTH = 30000;
  const wasTruncated = content.length > MAX_CONTENT_LENGTH;
  const truncatedContent = content.slice(0, MAX_CONTENT_LENGTH);

  if (wasTruncated) {
    const truncatedChars = content.length - MAX_CONTENT_LENGTH;
    const truncatedPercent = ((truncatedChars / content.length) * 100).toFixed(1);
    console.warn(
      `[BrandAnalysis] Content truncated: ${content.length.toLocaleString()} chars → ${MAX_CONTENT_LENGTH.toLocaleString()} chars ` +
      `(${truncatedPercent}% removed). Some brand information may be missing.`
    );
  } else {
    console.log(`[BrandAnalysis] Content length: ${content.length.toLocaleString()} chars (within limit)`);
  }

  const userMessage = `
Website: ${metadata.sourceURL || "unknown"}
Title: ${metadata.title || "unknown"}
Description: ${metadata.description || "none"}
OG Description: ${metadata.ogDescription || "none"}
Pages analyzed: ${pageCount || 1}

Content from website:
${truncatedContent}
`;

  const response = await model.invoke([
    new SystemMessage(ANALYSIS_SYSTEM_PROMPT),
    new HumanMessage(userMessage),
  ]);

  try {
    // Use robust JSON parser that handles nested objects correctly
    return parseJsonFromResponse(response.content, "Brand analysis");
  } catch (error) {
    console.error("Failed to parse brand analysis response:", error);
    return {
      business_name: null,
      industry: null,
      business_description: null,
      target_audience: null,
      colors: [],
      typography_hints: [],
      words_to_avoid: [],
      voice: {},
      confidence: "low",
    };
  }
}
