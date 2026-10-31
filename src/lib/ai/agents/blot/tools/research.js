/**
 * research: the live web, or competitors' ads in the Meta Ad Library (step 3, one tool for two).
 */
import { mergeTool } from "./mergeTool";
import { webSearchTool } from "@/lib/ai/shared/webSearch";
import { createResearchCompetitorAdsTool } from "@/lib/ai/agents/converse/tools/researchCompetitorAds";

export function createResearchTool(ctx = {}) {
  return mergeTool({
    description:
      "Look something up. "
      + "web: the live web for current Meta practice, algorithm changes or industry news, each result scored by authority and flagged for commercial bias; cite Meta's own docs when there are any. "
      + "competitor_ads: competitors' ads from the Meta Ad Library, shown in the Research panel. Search right away, in the owner's own words (strip only 'show me', 'ads' and the like): extra words sharpen the match, dropping one makes it broader and worse. "
      + "Default to all formats. Nothing there is ranked by performance, so call them the closest matches; how long one has run is a signal, not proof. "
      + "With results, say in a sentence or two what you see and point to the Research card instead of listing ads. With none, say so and suggest one or two other keywords, never a landscape from memory.",
    actions: {
      web: { tool: webSearchTool },
      competitor_ads: { tool: createResearchCompetitorAdsTool(ctx) },
    },
  });
}
