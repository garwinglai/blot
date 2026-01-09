/**
 * AI Functions for Lead Search
 * Query refinement, expansion, classification, and scoring
 */

import { createFastModel } from "./models";
import { HumanMessage, SystemMessage } from "@langchain/core/messages";

// =============================================================================
// QUERY EXPANSION - Transform user query into multiple targeted searches
// =============================================================================

const EXPAND_SYSTEM_PROMPT = `You are a search query expert. Transform the user's lead search query into exactly 3 web search queries optimized to find actual company websites (homepages, about pages, team pages).

CRITICAL RULES:
- NEVER use job-related terms: "hiring", "jobs", "careers", "positions", "openings", "wanted", "recruiting"
  These attract job boards (Indeed, Greenhouse, Lever) instead of company websites
- NEVER use directory terms: "list of", "top 10", "best", "directory", "startups in"
  These attract aggregator sites (BuiltIn, Crunchbase lists)

GOOD STRATEGIES:
- Add company-page indicators: "about us", "our team", "our story", "portfolio", "our work"
- Expand location terms (NYC → "New York", "Manhattan", "Brooklyn")
- Use industry terms: "design agency", "creative studio", "tech company", "software company"
- Target company identity pages, not job postings

Example for "startups in NYC that recently hired designers":
- BAD: "NYC startups hiring designers" (attracts job boards)
- GOOD: "New York design agency about us" (finds company pages)
- GOOD: "Manhattan creative studio our team" (finds company pages)
- GOOD: "Brooklyn tech startup portfolio design" (finds company pages)

Output JSON only:
{
  "queries": ["query1", "query2", "query3"],
  "reasoning": "Brief explanation of strategy"
}`;

/**
 * Expand a user query into multiple targeted search queries
 * @param {string} userQuery - The user's original query
 * @returns {Promise<{queries: string[], reasoning: string}>}
 */
export async function expandSearchQueries(userQuery) {
  const model = createFastModel();

  const response = await model.invoke([
    new SystemMessage(EXPAND_SYSTEM_PROMPT),
    new HumanMessage(userQuery),
  ]);

  try {
    const content = response.content;
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("No JSON found in response");
    }
    const result = JSON.parse(jsonMatch[0]);
    return {
      queries: result.queries || [userQuery],
      reasoning: result.reasoning || "",
    };
  } catch (error) {
    console.error("[AI] Failed to parse expand response:", error);
    return {
      queries: [userQuery],
      reasoning: "Fallback to original query",
    };
  }
}

// =============================================================================
// URL CLASSIFICATION - Filter out job boards, directories, articles
// =============================================================================

const CLASSIFY_SYSTEM_PROMPT = `Classify these search results. For each URL, determine if it's an actual company website that matches what the user was searching for.

User search: "{userQuery}"

Categories:
- "company" - Actual business website (homepage, about page, team page, portfolio)
- "directory" - Lists/aggregators (BuiltIn, Crunchbase lists, "top 10" articles, "best of" lists)
- "job_board" - Job postings (Indeed, Greenhouse, Lever, Workable, careers pages on other sites)
- "article" - News, blog posts, analysis, reviews
- "social" - Social media profiles (LinkedIn, Twitter, Facebook pages)
- "other" - Everything else

For "relevant", consider: does this result likely lead to a company that matches what the user is looking for?

Output JSON only:
{
  "results": [
    {"index": 0, "type": "company", "relevant": true, "confidence": 0.9},
    {"index": 1, "type": "directory", "relevant": false, "confidence": 0.95}
  ]
}`;

/**
 * Classify search results to filter out non-company pages
 * @param {Array} results - Array of {url, title, description}
 * @param {string} userQuery - Original user query for relevance checking
 * @returns {Promise<{results: Array}>}
 */
export async function classifySearchResults(results, userQuery) {
  const model = createFastModel();

  // Format results for the prompt
  const resultsText = results
    .map(
      (r, i) =>
        `${i}. URL: ${r.url}\n   Title: ${r.title || "N/A"}\n   Snippet: ${(r.description || "").slice(0, 150) || "N/A"}`
    )
    .join("\n\n");

  const prompt = CLASSIFY_SYSTEM_PROMPT.replace("{userQuery}", userQuery);

  const response = await model.invoke([
    new SystemMessage(prompt),
    new HumanMessage(resultsText),
  ]);

  try {
    const content = response.content;
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("No JSON found in response");
    }
    const result = JSON.parse(jsonMatch[0]);
    return {
      results: result.results || [],
    };
  } catch (error) {
    console.error("[AI] Failed to parse classify response:", error);
    // Return all as potential companies (fallback to domain filter)
    return {
      results: results.map((_, i) => ({
        index: i,
        type: "company",
        relevant: true,
        confidence: 0.5,
      })),
    };
  }
}

// =============================================================================
// LEAD SCORING - Score extracted leads against user criteria
// =============================================================================

const SCORE_SYSTEM_PROMPT = `You are evaluating leads against a user's search criteria. Score each lead 0-100 based on how well it matches what they were looking for.

User's original search: "{userQuery}"

For each lead, consider:
- Does the company type match? (startup vs established, agency vs product company)
- Does the location match? (if location was specified in the query)
- Does the industry/focus match? (if specified)
- Any other criteria implied by the query

Be STRICT with scoring:
- 80-100: Excellent match, clearly fits all criteria
- 60-79: Good match, fits most criteria
- 40-59: Partial match, fits some criteria but missing others
- 20-39: Poor match, barely fits
- 0-19: Not a match at all

If location was specified and the company is in a different location, score LOW.
If company type was specified (startup, agency, etc.) and it doesn't match, score LOW.

Output JSON only:
{
  "scores": [
    {"index": 0, "score": 85, "reason": "NYC startup, design-focused agency"},
    {"index": 1, "score": 25, "reason": "Located in San Francisco, not NYC"}
  ]
}`;

/**
 * Score extracted leads against the original user query criteria
 * @param {Array} leads - Array of extracted lead data
 * @param {string} userQuery - Original user query
 * @returns {Promise<{scores: Array}>}
 */
export async function scoreLeadsAgainstCriteria(leads, userQuery) {
  const model = createFastModel();

  // Format leads for scoring
  const leadsText = leads
    .map(
      (lead, i) =>
        `${i}. Company: ${lead.company_name || lead.title || "Unknown"}
   Location: ${lead.location || "Unknown"}
   Description: ${(lead.description || "N/A").slice(0, 200)}
   URL: ${lead.url}`
    )
    .join("\n\n");

  const prompt = SCORE_SYSTEM_PROMPT.replace("{userQuery}", userQuery);

  const response = await model.invoke([
    new SystemMessage(prompt),
    new HumanMessage(leadsText),
  ]);

  try {
    const content = response.content;
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("No JSON found in response");
    }
    const result = JSON.parse(jsonMatch[0]);
    return {
      scores: result.scores || [],
    };
  } catch (error) {
    console.error("[AI] Failed to parse score response:", error);
    // Return neutral scores (fallback)
    return {
      scores: leads.map((_, i) => ({
        index: i,
        score: 50,
        reason: "Unable to score",
      })),
    };
  }
}

// =============================================================================
// QUERY REFINEMENT (existing function)
// =============================================================================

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
