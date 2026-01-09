/**
 * Lead Search Pipeline
 * Light Query Refinement → Exa Search → Firecrawl Extraction
 */

import { searchCompanyUrls } from "@/services/exa";
import { extractCompanyData } from "./extract";
import { lightRefineQuery } from "@/lib/ai/leads";

/**
 * Search for leads using Exa and extract data with Firecrawl
 *
 * Flow:
 * 1. Light AI refinement (cleanup query for better search)
 * 2. Exa semantic search (finds company URLs)
 * 3. Firecrawl extraction (gets structured data)
 * 4. Return first N successful extractions
 */
export async function searchAndExtract({ query, count = 10, enrichments }) {
  // Light auto-refinement for better Exa results
  const refinedQuery = await lightRefineQuery(query);

  // Exa Search (with small buffer for extraction failures)
  const searchCount = Math.ceil(count * 1.2);
  const searchResults = await searchCompanyUrls({ query: refinedQuery, count: searchCount });

  if (searchResults.length === 0) {
    return {
      leads: [],
      stats: { searched: 0, extracted: 0, returned: 0 },
    };
  }

  // Firecrawl Extraction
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

  return {
    leads: finalLeads,
    stats: {
      searched: searchResults.length,
      extracted: extractedLeads.length,
      returned: finalLeads.length,
    },
  };
}
