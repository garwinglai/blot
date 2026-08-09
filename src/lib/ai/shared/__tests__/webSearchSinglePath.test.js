import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * ONE thing may spend on web search during a chat turn: Blot's `web_search` tool.
 *
 * There used to be two. A pre-turn classifier flag (`needs_web_search`) fired a
 * speculative Tavily search and injected the results into the system prompt,
 * while the tool stayed registered and could search again — two spenders in one
 * turn, ~16 credits each, with no way to dedupe them (the prefetch built its
 * query from the raw message, the tool's is model-authored, so the strings never
 * matched even when the intent did).
 *
 * The prefetch was deleted rather than guarded, because it was also the worse
 * searcher (no authority scoring, no bias flag, no recency window), it blocked
 * the stream before Blot said a word, and the classifier judging it sees one
 * message with none of the context Blot has.
 *
 * This test pins that decision. A second search path is easy to reintroduce by
 * accident — it reads as a latency win right up until you look at the bill.
 */

const SRC = join(process.cwd(), "src");
const read = (rel) => readFileSync(join(SRC, rel), "utf8");

describe("web search has exactly one spending path", () => {
  it("the chat route does not search before the turn runs", () => {
    const route = read("app/api/chat/stream/route.js");
    // Comments explaining the removal are fine; a call is not.
    const code = route.replace(/\/\/.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");
    expect(code).not.toMatch(/getTavilyClient|fetchWebSearchResults|needs_web_search/);
  });

  it("webSearch.js exports the tool and nothing else that searches", () => {
    const mod = read("lib/ai/shared/webSearch.js");
    const exported = [...mod.matchAll(/^export (?:const|function|async function) (\w+)/gm)].map((m) => m[1]);
    expect(exported).toEqual(["webSearchTool"]);
  });

  it("every Tavily call site still records its own usage", () => {
    // The double-charge fix must not have loosened the single-charge one.
    for (const rel of ["lib/ai/shared/webSearch.js", "lib/ai/agents/strategist/funnelEstimatorGrounded.js"]) {
      const body = read(rel);
      const searches = (body.match(/getTavilyClient\s*\(/g) || []).length;
      const debits = (body.match(/recordWebSearchUsage\s*\(\s*\{/g) || []).length;
      expect(debits, `${rel}: ${searches} search(es), ${debits} debit(s)`).toBe(searches);
    }
  });
});
