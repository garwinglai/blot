/**
 * Firecrawl Data Extraction
 * Extract structured company data from URLs
 */

import { getFirecrawlClient } from "./client";
import { buildExtractionSchema, buildExtractionPrompt, buildSystemPrompt } from "./utils";

const ENRICHMENT_KEYS = ["email", "phone", "website", "linkedin", "twitter", "instagram", "description", "industry", "location", "founded"];
const EXTRACTION_TIMEOUT = 20000; // 20s max per URL

function hasAnyEnrichment(data) {
  return ENRICHMENT_KEYS.some((key) => data[key] !== null && data[key] !== undefined);
}

/** Wrap extraction with timeout */
function withTimeout(promise, ms, url) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(`Timeout after ${ms}ms`)), ms)),
  ]).catch((error) => {
    console.warn(`[Firecrawl] ${url}: ${error.message}`);
    return { url, company_name: null, extractionSuccess: false };
  });
}

/** Extract structured company data from URLs */
export async function extractCompanyData({ urls, enrichments }) {
  if (!urls || urls.length === 0) return [];

  const firecrawl = getFirecrawlClient();
  const schema = buildExtractionSchema(enrichments);
  const prompt = buildExtractionPrompt(enrichments);
  const systemPrompt = buildSystemPrompt();

  const extractionPromises = urls.map((url) =>
    withTimeout(
      (async () => {
        const response = await firecrawl.extract({
          urls: [url],
          prompt,
          schema,
          systemPrompt,
          scrapeOptions: { timeout: 15000, onlyMainContent: false },
        });
        const extracted = response.data || response;
        if (extracted && (extracted.company_name || hasAnyEnrichment(extracted))) {
          return { url, ...extracted, extractionSuccess: true };
        }
        return { url, company_name: null, extractionSuccess: false };
      })(),
      EXTRACTION_TIMEOUT,
      url
    )
  );

  const results = await Promise.all(extractionPromises);
  return results.filter((r) => r.extractionSuccess);
}
