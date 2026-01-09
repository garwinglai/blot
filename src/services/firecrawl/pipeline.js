/**
 * Lead Search Pipeline
 * Exa Search → Firecrawl Extraction → Optional AI Scoring
 */

import { scoreLeadsAgainstCriteria } from "@/lib/ai/leads";
import { searchCompanyUrls } from "@/services/exa";
import { extractCompanyData } from "./extract";

/**
 * Search for leads using Exa and extract data with Firecrawl
 *
 * Flow:
 * 1. Exa semantic search with category:"company" (finds relevant company URLs)
 * 2. Firecrawl extraction (gets structured data from each URL)
 * 3. Optional: Claude scores leads against criteria
 */
export async function searchAndExtract({ query, count = 10, enrichments }) {
  const totalStart = Date.now();

  console.log("\n" + "=".repeat(60));
  console.log("[Lead Search] STARTING SEARCH");
  console.log("=".repeat(60));
  console.log(`  Query: "${query}"`);
  console.log(`  Requested: ${count} leads`);

  // =========================================================================
  // Step 1: Exa Semantic Search
  // =========================================================================
  const searchCount = Math.ceil(count * 1.5); // overfetch for extraction failures
  const searchResults = await searchCompanyUrls({ query, count: searchCount });

  if (searchResults.length === 0) {
    console.log("\n❌ No company URLs found");
    return {
      searchResults: [],
      leads: [],
      stats: { searched: 0, extracted: 0, returned: 0 },
    };
  }

  // =========================================================================
  // Step 2: Firecrawl Extraction
  // =========================================================================
  const urlsToExtract = searchResults.map((r) => r.url);
  const extractedLeads = await extractCompanyData({ urls: urlsToExtract, enrichments });

  if (extractedLeads.length === 0) {
    console.log("\n❌ No data extracted from any URL");
    return {
      searchResults,
      leads: [],
      stats: { searched: searchResults.length, extracted: 0, returned: 0 },
    };
  }

  // =========================================================================
  // Step 3: Optional Lead Scoring (if we have more than requested)
  // =========================================================================
  let finalLeads;

  if (extractedLeads.length > count) {
    console.log("\n" + "=".repeat(60));
    console.log("[AI] ⭐ LEAD SCORING");
    console.log("=".repeat(60));

    try {
      const scoreStart = Date.now();
      const { scores } = await scoreLeadsAgainstCriteria(extractedLeads, query);
      const scoreTime = ((Date.now() - scoreStart) / 1000).toFixed(1);

      const scoredLeads = extractedLeads.map((lead, i) => {
        const scoreData = scores.find((s) => s.index === i) || { score: 50, reason: "No score" };
        return {
          ...lead,
          relevanceScore: scoreData.score,
          relevanceReason: scoreData.reason,
        };
      });

      // Sort by score and take top N
      finalLeads = scoredLeads
        .sort((a, b) => b.relevanceScore - a.relevanceScore)
        .slice(0, count);

      console.log(`  ✅ Scored ${extractedLeads.length} leads in ${scoreTime}s`);
      console.log(`  Returning top ${finalLeads.length} by relevance`);
    } catch (err) {
      console.warn(`  ⚠️ Scoring failed: ${err.message}`);
      console.log("  → Returning first N extracted leads");
      finalLeads = extractedLeads.slice(0, count);
    }
  } else {
    // No need to score, we have exactly what we need
    finalLeads = extractedLeads;
  }

  // Merge with search result metadata
  const mergedLeads = finalLeads.map((lead) => {
    const searchResult = searchResults.find((r) => r.url === lead.url);
    return {
      ...lead,
      title: lead.company_name || searchResult?.title || "Unknown Company",
      sourceUrl: lead.url,
      searchTitle: searchResult?.title,
    };
  });

  const totalTime = ((Date.now() - totalStart) / 1000).toFixed(1);

  console.log("\n" + "=".repeat(60));
  console.log("[Lead Search] ✨ COMPLETE");
  console.log("=".repeat(60));
  console.log(`  Requested: ${count} | Returned: ${mergedLeads.length} leads`);
  console.log(`  Pipeline: ${searchResults.length} URLs → ${extractedLeads.length} extracted → ${mergedLeads.length} returned`);
  console.log(`  Total time: ${totalTime}s`);
  console.log("=".repeat(60) + "\n");

  return {
    searchResults,
    leads: mergedLeads,
    stats: {
      searched: searchResults.length,
      extracted: extractedLeads.length,
      returned: mergedLeads.length,
    },
  };
}
