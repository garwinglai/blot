/**
 * AI Functions for Brand Analysis
 * Extracts comprehensive brand profile from crawled website content
 */

import { createFastModel } from "./models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";
import { INDUSTRIES, VOICE_SPECTRUMS } from "@/data/brandOptions";

// Typography options that match the UI (8 options)
const TYPOGRAPHY_OPTIONS = ["Serif", "Sans-Serif", "Modern", "Bold", "Minimal", "Playful", "Technical", "Hand-drawn"];

const ANALYSIS_SYSTEM_PROMPT = `You analyze website content to extract a brand profile.

From the provided website content, extract:

## Business Context
1. Business name (from title, logo, or prominent headings)
2. Industry (pick closest from list)
3. Business description (2-3 sentences about what they do)
4. Target audience (who they're speaking to)

## Visual Style
5. Typography style (pick 1-3 from: ${TYPOGRAPHY_OPTIONS.join(", ")})

## Voice & Messaging
6. Words to avoid (based on their tone - words that would feel off-brand)
7. Voice characteristics - for each spectrum, pick the option that best fits:
${VOICE_SPECTRUMS.map((s) => `    - ${s.label}: ${s.options.join(" | ")}`).join("\n")}

## Fallback Color Extraction (only if not already extracted)
8. If you see hex color codes mentioned in the content, extract:
   - PRIMARY: The main brand color (dominant non-neutral color)
   - SECONDARY: A supporting brand color
   Return as array of hex codes like ["#FF5733", "#3498DB"]
   AVOID black (#000000), white (#FFFFFF), or grays unless truly signature colors.

## Reference Data
Industries: ${INDUSTRIES.join(", ")}

Output valid JSON only:
{
  "business_name": "string or null",
  "industry": "string from list or null",
  "business_description": "string or null",
  "target_audience": "string or null",
  "typography_hints": ["1-3 style labels from the list"],
  "words_to_avoid": ["array of words/phrases that feel off-brand"],
  "voice": {
    "Energy": "Calm|Balanced|Energetic",
    "Formality": "Casual|Conversational|Professional",
    "Personality": "Warm|Friendly|Playful",
    "Presence": "Approachable|Confident|Authoritative",
    "Expression": "Minimal|Refined|Bold"
  },
  "colors": ["PRIMARY hex", "SECONDARY hex"],
  "confidence": "low|medium|high"
}

Be thorough but conservative - extract what you can confidently determine. Set fields to null/empty if uncertain.`;

/**
 * Check if a hex color is a neutral (black, white, or gray)
 */
function isNeutralColor(hex) {
  const normalized = hex.toLowerCase().replace("#", "");
  // Common neutrals to filter
  const neutrals = ["000", "fff", "000000", "ffffff", "111", "222", "333", "eee", "ddd", "ccc", "bbb", "aaa", "999", "888", "777", "666", "555", "444"];
  if (neutrals.includes(normalized)) return true;

  // Check if it's a gray (R ≈ G ≈ B)
  if (normalized.length === 6) {
    const r = parseInt(normalized.slice(0, 2), 16);
    const g = parseInt(normalized.slice(2, 4), 16);
    const b = parseInt(normalized.slice(4, 6), 16);
    const maxDiff = Math.max(Math.abs(r - g), Math.abs(g - b), Math.abs(r - b));
    return maxDiff < 20; // Very close to gray
  }
  return false;
}

/**
 * Extract color-related CSS from HTML content
 * Looks for inline styles, CSS properties with color values
 */
function extractColorHints(html) {
  if (!html) return "";

  const colorPatterns = [];

  // Extract hex colors
  const hexMatches = html.match(/#[0-9A-Fa-f]{3,6}\b/g) || [];
  colorPatterns.push(...new Set(hexMatches));

  // Extract rgb/rgba colors
  const rgbMatches = html.match(/rgba?\([^)]+\)/g) || [];
  colorPatterns.push(...new Set(rgbMatches));

  // Extract style attributes with color info
  const styleMatches = html.match(/style="[^"]*(?:color|background)[^"]*"/gi) || [];

  if (colorPatterns.length === 0 && styleMatches.length === 0) {
    return "";
  }

  // Separate brand colors from neutrals
  const brandColors = colorPatterns.filter((c) => !isNeutralColor(c));
  const neutralColors = colorPatterns.filter((c) => isNeutralColor(c));

  return `\n\n--- Color hints extracted from HTML ---
BRAND COLORS (use these for PRIMARY/SECONDARY): ${brandColors.slice(0, 15).join(", ") || "none found - look for colors in content"}
Neutral colors: ${neutralColors.slice(0, 5).join(", ") || "none"}
Style attributes: ${styleMatches.slice(0, 5).join(" | ") || "none"}`;
}

/**
 * Extract logo URL from HTML content
 * Prioritizes logos with header-related class names to avoid customer/partner logos
 */
export function extractLogoUrl(html, baseUrl) {
  if (!html) return null;

  // Helper to extract src from an img tag
  const extractSrc = (imgTag) => {
    const srcMatch = imgTag.match(/src="([^"]+)"/i);
    return srcMatch?.[1] || null;
  };

  // Helper to resolve relative URLs
  const resolveUrl = (url) => {
    if (!url || url.startsWith("http")) return url;
    try {
      const base = new URL(baseUrl);
      if (url.startsWith("//")) return `${base.protocol}${url}`;
      if (url.startsWith("/")) return `${base.origin}${url}`;
      return `${base.origin}/${url}`;
    } catch {
      return null;
    }
  };

  // Get all img tags
  const imgTags = html.match(/<img[^>]+>/gi) || [];

  // 1. BEST: Look for img with "header" AND "logo" in class/attributes (e.g., header__logo-image)
  for (const tag of imgTags) {
    if (/header/i.test(tag) && /logo/i.test(tag)) {
      const src = extractSrc(tag);
      if (src) {
        return resolveUrl(src);
      }
    }
  }

  // 2. Look for img with "site-logo" or "brand-logo" or "main-logo" pattern
  for (const tag of imgTags) {
    if (/(?:site|brand|main|navbar|nav)[-_]?logo/i.test(tag)) {
      const src = extractSrc(tag);
      if (src) {
        return resolveUrl(src);
      }
    }
  }

  // 3. Apple touch icon (often a good logo, defined in <head>)
  const linkTags = html.match(/<link[^>]+>/gi) || [];
  for (const tag of linkTags) {
    if (/apple-touch-icon/i.test(tag)) {
      const hrefMatch = tag.match(/href="([^"]+)"/i);
      if (hrefMatch?.[1]) {
        return resolveUrl(hrefMatch[1]);
      }
    }
  }

  // 4. Favicon (good fallback)
  for (const tag of linkTags) {
    if (/rel="(?:shortcut )?icon"/i.test(tag)) {
      const hrefMatch = tag.match(/href="([^"]+)"/i);
      if (hrefMatch?.[1]) {
        return resolveUrl(hrefMatch[1]);
      }
    }
  }

  // 5. Any img with just "logo" in class (less reliable but better than nothing)
  // Only take the FIRST one to avoid partner/customer logos further down
  for (const tag of imgTags) {
    if (/class="[^"]*logo[^"]*"/i.test(tag)) {
      const src = extractSrc(tag);
      if (src) {
        return resolveUrl(src);
      }
    }
  }

  return null;
}

/**
 * Combine content from multiple crawled pages
 */
function combinePageContent(crawlData) {
  // Handle crawl response with multiple pages
  const pages = crawlData.data || [];

  if (!Array.isArray(pages) || pages.length === 0) {
    // Fallback for single page scrape format
    return {
      content: crawlData.data?.markdown || "",
      metadata: crawlData.data?.metadata || {},
      pageCount: 1,
    };
  }

  // Combine markdown from all pages, prioritizing homepage
  const contentParts = [];
  let primaryMetadata = {};
  let colorHints = "";

  for (const page of pages) {
    const markdown = page.markdown || "";
    const html = page.html || "";
    const metadata = page.metadata || {};

    // Use first page's metadata as primary
    if (Object.keys(primaryMetadata).length === 0) {
      primaryMetadata = metadata;
      // Extract color hints from homepage HTML
      colorHints = extractColorHints(html);
    }

    // Add page content with source URL header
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

  // Limit content to avoid token limits (roughly 30k chars = ~7.5k tokens)
  const truncatedContent = content.slice(0, 30000);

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
    const jsonMatch = response.content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("No JSON found in response");
    }
    return JSON.parse(jsonMatch[0]);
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
