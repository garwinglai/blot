/**
 * AI Functions for Lead Search
 * Query refinement and optimization for Exa searches
 */

import { createFastModel } from "./models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";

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
  const model = createFastModel();

  const response = await model.invoke([
    new SystemMessage(REFINE_SYSTEM_PROMPT),
    new HumanMessage(userQuery),
  ]);

  try {
    // Extract JSON from response
    const content = response.content;
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("No JSON found in response");
    }
    const result = JSON.parse(jsonMatch[0]);
    return {
      query: result.query || userQuery,
      explanation: result.explanation || "Query looks good as-is.",
      tooVague: result.tooVague || false,
    };
  } catch (error) {
    // Fallback: return original with minimal explanation
    console.error("Failed to parse refine response:", error);
    return {
      query: userQuery,
      explanation: "Query looks good as-is.",
      tooVague: false,
    };
  }
}
