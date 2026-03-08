/**
 * Industry Benchmark Scraper
 * Searches for Meta/Facebook ads benchmarks for a specific industry,
 * extracts structured CPC/CPL/CPA data, and stores on business_profiles.
 */

import { z } from "zod";
import { getTavilyClient } from "@/services/tavily/client";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { validateBenchmarks } from "@/playbooks/industryBenchmarks";

const benchmarkSchema = z.object({
  cpc_cents: z.number().int().positive(),
  cpl_cents: z.number().int().positive(),
  cpa_cents: z.number().int().positive(),
  cpm_low_cents: z.number().int().positive(),
  cpm_high_cents: z.number().int().positive(),
  industry_label: z.string(),
  sources: z.array(z.object({
    name: z.string(),
    url: z.string(),
  })).default([]),
});

async function searchIndustryBenchmarks(industry, businessDescription) {
  const client = getTavilyClient();
  const query = `${industry} Meta Facebook ads CPC CPL CPA benchmarks 2025 2026`;
  const response = await client.search(query, {
    maxResults: 5,
    searchDepth: "advanced",
  });
  return response.results || [];
}

async function extractBenchmarksFromResults(searchResults, industry) {
  const context = searchResults
    .map((r) => `Source: ${r.title} (${r.url})\n${r.content}`)
    .join("\n\n---\n\n")
    .slice(0, 12000);

  const { object } = await generateObjectWithFallback("fast", {
    schema: benchmarkSchema,
    prompt: `Extract Meta/Facebook advertising benchmarks for the "${industry}" industry from these search results. Cross-reference multiple sources and use median values when they differ.\n\nReturn:\n- cpc_cents: average cost per click in cents\n- cpl_cents: average cost per lead in cents\n- cpa_cents: average cost per acquisition/purchase in cents\n- cpm_low_cents: low end of CPM range in cents\n- cpm_high_cents: high end of CPM range in cents\n- industry_label: normalized industry name\n- sources: array of {name, url} for the sources used\n\nSearch results:\n${context}`,
  });

  return object;
}

/**
 * End-to-end: search for benchmarks, extract, and store on business_profiles.
 * All failures are caught silently — benchmarks are optional enrichment.
 */
export async function fetchAndStoreIndustryBenchmarks(supabase, businessProfileId, industry, businessDescription) {
  try {
    const results = await searchIndustryBenchmarks(industry, businessDescription);
    if (!results.length) return null;

    const raw = await extractBenchmarksFromResults(results, industry);
    if (!raw) return null;
    const benchmarks = validateBenchmarks(raw);

    await supabase
      .from("business_profiles")
      .update({
        industry_benchmarks: benchmarks,
        benchmarks_fetched_at: new Date().toISOString(),
      })
      .eq("id", businessProfileId);

    console.log(`[Benchmarks] Stored for "${industry}": CPC $${(benchmarks.cpc_cents / 100).toFixed(2)}, CPL $${(benchmarks.cpl_cents / 100).toFixed(2)}, CPA $${(benchmarks.cpa_cents / 100).toFixed(2)}`);
    return benchmarks;
  } catch (e) {
    console.log("[Benchmarks] Scraping failed:", e.message);
    return null;
  }
}
