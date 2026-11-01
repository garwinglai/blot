/**
 * read_campaign: the owner's campaigns on Meta, and the ads one is running (step 3, one tool for five).
 */
import { mergeTool } from "./mergeTool";
import { createListCampaignsTool } from "@/lib/ai/agents/analyst/tools/listCampaigns";
import { createAskCampaignForActionTool } from "@/lib/ai/agents/analyst/tools/askCampaignForAction";
import { createConsultCampaignSummaryTool } from "@/lib/ai/agents/converse/tools/consultCampaignSummary";
import { createGetAccountSpendStatusTool } from "@/lib/ai/agents/analyst/tools/getAccountSpendStatus";
import { createViewRunningCreativeTool } from "@/lib/ai/agents/analyst/tools/viewRunningCreative";

const NO_META = "Meta isn't connected, so there is nothing to read yet.";
const OPEN = "A campaign is already open: its numbers are in your context.";

export function createReadCampaignTool(ctx = {}) {
  const meta = Boolean(ctx.metaAccessToken);
  const open = Boolean(ctx.hasCampaignContext);
  return mergeTool({
    description:
      "Read the owner's Meta campaigns. "
      + "pick: put up a picker of their campaigns. With intent (pause, resume, scale, duplicate, archive) their tap starts that change; "
      + "with no intent it is how a campaign gets analyzed: their tap opens its panel and they press Analyze there, so never write an analysis yourself from numbers in chat. "
      + "It reads their account, so call it before ever saying they have no campaigns; paused, finished and not-yet-live campaigns all count. "
      + "list: the campaigns to choose from. summary: account-level results for a date range. "
      + "spend_status: the account's spending limit, what it has spent and whether it can deliver, read live. "
      + "look_at_ads: see the images of ads running on the open campaign (pass ad_ids from its context), before proposing a refresh or new angle.",
    actions: {
      pick: { tool: createAskCampaignForActionTool(ctx), ...((open) && { why: OPEN }) },
      list: { tool: createListCampaignsTool(ctx), ...((open) && { why: OPEN }) },
      summary: { tool: createConsultCampaignSummaryTool(ctx), ...(!(meta) && { why: NO_META }) },
      spend_status: { tool: createGetAccountSpendStatusTool(ctx), ...(!(meta && ctx.adAccountId) && { why: NO_META }) },
      look_at_ads: { tool: createViewRunningCreativeTool(ctx), ...(!(open) && { why: "No campaign is open. Use pick first." }) },
    },
  });
}
