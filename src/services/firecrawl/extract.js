/**
 * Firecrawl Data Extraction
 * Extract structured company data from URLs
 */

import { getFirecrawlClient } from "./client";
import { buildExtractionSchema, buildExtractionPrompt } from "./utils";

/**
 * Extract structured company data from URLs
 * Runs all extractions in parallel for speed
 */
export async function extractCompanyData({ urls, enrichments }) {
  if (!urls || urls.length === 0) {
    return [];
  }

  const firecrawl = getFirecrawlClient();
  const schema = buildExtractionSchema(enrichments);
  const prompt = buildExtractionPrompt(enrichments);

  // Process all URLs in parallel
  const extractionPromises = urls.map(async (url) => {
    try {
      const response = await firecrawl.extract({
        urls: [url],
        prompt,
        schema,
      });

      const extracted = response.data || response;
      if (extracted && extracted.company_name) {
        return {
          url,
          ...extracted,
          extractionSuccess: true,
        };
      } else {
        return {
          url,
          company_name: null,
          extractionSuccess: false,
        };
      }
    } catch {
      return {
        url,
        company_name: null,
        extractionSuccess: false,
      };
    }
  });

  const results = await Promise.all(extractionPromises);

  // Filter out failed extractions
  return results.filter((r) => r.extractionSuccess && r.company_name);
}
