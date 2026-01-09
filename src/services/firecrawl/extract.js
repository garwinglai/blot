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

  console.log("\n" + "=".repeat(60));
  console.log("[Firecrawl] 📦 EXTRACTION PHASE");
  console.log("=".repeat(60));
  console.log(`  Extracting from ${urls.length} URLs (all in parallel)`);
  console.log(`  Fields: ${Object.keys(schema.properties).join(", ")}`);

  const extractStart = Date.now();

  // Process all URLs in parallel
  const extractionPromises = urls.map(async (url) => {
    const urlShort = url.length > 50 ? url.substring(0, 50) + "..." : url;

    try {
      const response = await firecrawl.extract({
        urls: [url],
        prompt,
        schema,
      });

      const extracted = response.data || response;
      if (extracted && (extracted.company_name || extracted.email)) {
        console.log(`    ✅ ${extracted.company_name || "Unknown"} - ${extracted.email || "no email"}`);
        return {
          url,
          ...extracted,
          extractionSuccess: true,
        };
      } else {
        console.log(`    ⚠️  No data: ${urlShort}`);
        return {
          url,
          company_name: null,
          email: null,
          extractionSuccess: false,
        };
      }
    } catch (error) {
      console.log(`    ❌ Error: ${urlShort}`);
      console.log(`       → ${error.message}`);
      return {
        url,
        company_name: null,
        email: null,
        extractionSuccess: false,
        extractionError: error.message,
      };
    }
  });

  const results = await Promise.all(extractionPromises);
  const extractTime = ((Date.now() - extractStart) / 1000).toFixed(1);

  // Filter out failed extractions
  const successfulResults = results.filter(
    (r) => r.extractionSuccess && (r.company_name || r.email)
  );
  const failCount = results.length - successfulResults.length;

  console.log("-".repeat(60));
  console.log(`  ⏱️  Extraction completed in ${extractTime}s`);
  console.log(`  ✅ Success: ${successfulResults.length} | ⚠️  Failed: ${failCount}`);

  return successfulResults;
}
