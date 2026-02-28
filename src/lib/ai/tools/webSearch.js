/**
 * Web search via Tavily — pre-fetches results for injection into system prompt.
 * Works with all models. No tool/maxSteps dependency.
 */

import { getTavilyClient } from "@/services/tavily";
import { generateTextWithFallback } from "@/lib/ai/core/router";

/**
 * Build a search query enriched with business context.
 * Turns "who are my biggest competitors?" into
 * "NomoHaus competitors modern pet furniture 2026".
 */
function buildSearchQuery(userMessage, businessContext) {
  const name = businessContext?.businessName;
  const niche = businessContext?.nicheCategory;
  if (!name && !niche) return userMessage;

  const parts = [userMessage];
  if (name) parts.push(name);
  if (niche && niche !== "general") parts.push(niche);
  return parts.join(" ");
}

/**
 * Search the web and return formatted results for prompt injection.
 * @param {string} userMessage - Raw user message
 * @param {{ businessName?: string, nicheCategory?: string }} [businessContext]
 * @returns {Promise<string>} Formatted search results block for system prompt
 */
export async function fetchWebSearchResults(userMessage, businessContext) {
  try {
    const query = buildSearchQuery(userMessage, businessContext);
    const client = getTavilyClient();
    const response = await client.search(query, {
      maxResults: 5,
      searchDepth: "advanced",
      includeAnswer: true,
    });

    const results = response?.results ?? [];
    if (!results.length && !response?.answer) return "";

    const formatted = results
      .slice(0, 5)
      .map((r, i) => {
        const title = r.title || "Untitled";
        const url = r.url || "";
        const snippet = r.content?.slice(0, 400) || "";
        return `[${i + 1}] ${title}\n    URL: ${url}\n    ${snippet}`;
      })
      .join("\n\n");

    let block = `\n\nWEB SEARCH RESULTS for "${query}":\n${formatted}`;
    if (response.answer) {
      block += `\n\nSUMMARY: ${response.answer}`;
    }
    block += `\n\nINSTRUCTIONS: Synthesize these search results into a helpful response. Cite sources inline using [Source Name](url) format. If results are sparse, say what you found and note gaps.`;
    return block;
  } catch (err) {
    console.error("[webSearch] Tavily error:", err.message);
    return "";
  }
}

/**
 * LLM-based classifier: does this message need current web data?
 * Uses the fast model tier (~200ms, ~$0.001). Falls back to false on error.
 * @param {string} userMessage
 * @returns {Promise<boolean>}
 */
export async function classifyNeedsWebSearch(userMessage) {
  try {
    const { text } = await generateTextWithFallback("fast", {
      system: `You decide if a user message needs a live web search to answer well. Reply ONLY "yes" or "no".

Answer "yes" if the message asks about:
- Competitors, market landscape, or industry benchmarks
- Current trends, recent news, or what's working now
- Platform updates, algorithm changes, or new features
- Specific companies, tools, or services the user wants compared
- Any question where stale or generic knowledge would be unhelpful

Answer "no" if:
- It's a campaign setup action (budget, audience, images, draft)
- It's a general how-to or educational question about ads
- It can be fully answered with general advertising knowledge
- It's a greeting, confirmation, or short reply`,
      prompt: userMessage,
      maxTokens: 3,
    });
    return text.trim().toLowerCase().startsWith("yes");
  } catch {
    return false;
  }
}
