/**
 * AI Functions for Lead Search
 * Query refinement for the manual "Optimize" button
 */

import { generateTextWithFallback } from "../core";
import { safeJsonParse } from "@/lib/ads/pipeline/utils/jsonParser";

/**
 * Deep refinement prompt - runs on user request via "Optimize" button
 */
const REFINE_SYSTEM_PROMPT = `You refine natural language queries for lead/prospect search.
Users could be looking for anything: local businesses, events, suppliers, retail stores, restaurants, service providers, organizations, venues, people, or companies of any size.

Your goal is to make queries more specific and search-optimized while preserving the user's intent.

Guidelines:
- Add specificity where helpful: location, size, category, type
- Expand abbreviations and clarify vague terms
- Keep the query natural and readable
- Don't add criteria the user didn't imply
- If the query is already good, make minimal changes
- Be open to all kinds of searches - mom and pop shops, local events, suppliers, retailers, agencies, etc.

If the query is too vague, nonsensical, or completely unrelated to finding leads/prospects (like "asdfgh" or "hello" or "what's 2+2"), set tooVague to true.

Output valid JSON only:
{
  "query": "the refined search query (or empty string if tooVague)",
  "explanation": "1-2 sentence explanation of what you improved",
  "tooVague": false
}`;

/**
 * Refine a natural language lead search query using Claude
 * @param {string} userQuery - The user's original query
 * @returns {Promise<{query: string, explanation: string, tooVague: boolean}>}
 */
export async function refineLeadQuery(userQuery) {
  const { text } = await generateTextWithFallback("fast", {
    system: REFINE_SYSTEM_PROMPT,
    prompt: userQuery,
    maxTokens: 512,
  });

  // Use robust JSON parser that handles nested objects correctly
  const result = safeJsonParse(text, null, "Lead query refinement");
  if (result) {
    return {
      query: result.query || userQuery,
      explanation: result.explanation || "Query looks good as-is.",
      tooVague: result.tooVague || false,
    };
  }

  // Fallback if parsing fails
  return {
    query: userQuery,
    explanation: "Query looks good as-is.",
    tooVague: false,
  };
}
