/**
 * page: open a web page and see it, re-read a landing page after a fix, or hand the owner the
 * analyzer (step 3, one tool for four).
 */
import { mergeTool } from "./mergeTool";
import { createInspectWebsiteTool } from "@/lib/ai/agents/blot/simple/inspectWebsite";
import { createInspectLandingPageTool } from "@/lib/ai/agents/analyst/tools/inspectLandingPage";
import { createRecheckLandingPageTool } from "@/lib/ai/agents/analyst/tools/recheckLandingPage";
import { createOpenPageAnalysisTool } from "@/lib/ai/agents/blot/simple/openPageAnalysis";
import { LANDING_PAGE_ENABLED } from "@/lib/ads/landing/landingPageEnabled";

const NO_CAMPAIGN = "That needs a campaign open. Use read with the URL instead.";

export function createPageTool(ctx = {}) {
  const open = Boolean(ctx.hasCampaignContext);
  return mergeTool({
    description:
      "See a web page instead of guessing from its address. "
      + "read: open a page the owner shares and get its copy plus phone and desktop screenshots. Pass the URL as they gave it, and product_id when it sells one product so a price that differs from their record gets caught. "
      + "read_ad_page: the open campaign's landing page (its Link URL from the campaign context), to diagnose a landing or checkout leak. "
      + "recheck: read the campaign's page again after the owner says they changed it, and get it beside the previous read so you can say what moved. "
      + (LANDING_PAGE_ENABLED
        ? "open_analyzer: when they ask to analyze or audit a landing page, give them a button to the analyzer, which renders the page beside every finding with load speed; then answer questions about it here. "
        : "There is no saved page report right now: for a full audit, read the page and say what you would change first. ")
      + "Your reply is all the owner sees of a read.",
    actions: {
      read: { tool: createInspectWebsiteTool(ctx) },
      read_ad_page: { tool: createInspectLandingPageTool(ctx), ...(!(open) && { why: NO_CAMPAIGN }) },
      recheck: { tool: createRecheckLandingPageTool(ctx), ...(!(open) && { why: NO_CAMPAIGN }) },
      open_analyzer: { tool: createOpenPageAnalysisTool(ctx), ...(!(LANDING_PAGE_ENABLED) && { why: "The page analyzer is off right now. Use read." }) },
    },
  });
}
