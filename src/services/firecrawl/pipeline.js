/**
 * Lead Search Pipeline
 * Exa Search → Firecrawl Extraction
 */

import { searchCompanyUrls } from "@/services/exa";
import { extractCompanyData } from "./extract";

/**
 * Search for leads using Exa and extract data with Firecrawl
 *
 * Flow:
 * 1. Exa semantic search (finds company URLs)
 * 2. Firecrawl extraction (gets structured data)
 * 3. Return first N successful extractions
 */
export async function searchAndExtract({ query, count = 10, enrichments }) {
  const totalStart = Date.now();

  console.log("\n" + "=".repeat(60));
  console.log("[Lead Search] START");
  console.log("=".repeat(60));
  console.log(`  Query: "${query}"`);
  console.log(`  Requested: ${count} leads`);

  // Step 1: Exa Search (with small buffer for extraction failures)
  const searchCount = Math.ceil(count * 1.2);
  const searchResults = await searchCompanyUrls({ query, count: searchCount });

  if (searchResults.length === 0) {
    return {
      leads: [],
      stats: { searched: 0, extracted: 0, returned: 0 },
    };
  }

  // Step 2: Firecrawl Extraction
  const urlsToExtract = searchResults.map((r) => r.url);
  const extractedLeads = await extractCompanyData({ urls: urlsToExtract, enrichments });

  // Take first N successful extractions
  const finalLeads = extractedLeads.slice(0, count).map((lead) => {
    const searchResult = searchResults.find((r) => r.url === lead.url);
    return {
      ...lead,
      title: lead.company_name || searchResult?.title || "Unknown Company",
      sourceUrl: lead.url,
    };
  });

  const totalTime = ((Date.now() - totalStart) / 1000).toFixed(1);

  console.log("\n" + "=".repeat(60));
  console.log("[Lead Search] COMPLETE");
  console.log("=".repeat(60));
  console.log(`  ${searchResults.length} URLs → ${extractedLeads.length} extracted → ${finalLeads.length} returned`);
  console.log(`  Total: ${totalTime}s`);

  return {
    leads: finalLeads,
    stats: {
      searched: searchResults.length,
      extracted: extractedLeads.length,
      returned: finalLeads.length,
    },
  };
}
