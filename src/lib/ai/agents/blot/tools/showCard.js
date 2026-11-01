/**
 * show_card: a card that asks the owner for something only they can give (step 3, one tool for two).
 */
import { mergeTool } from "./mergeTool";
import { createRequestAssetUploadTool } from "@/lib/ai/agents/blot/creativePhase/tools/requestAssetUpload";
import { createRequestBusinessAddressTool } from "@/lib/ai/agents/converse/tools/requestBusinessAddress";

export function createShowCardTool(ctx = {}) {
  return mergeTool({
    description:
      "Put up a card for the owner to fill in. "
      + "business_address: when you decided a campaign should run on a local radius and no usable address is on file; never take an address as plain text. "
      + "asset_upload: when the ads need more images than they have shared, or other shapes, with the reason in reason.",
    actions: {
      business_address: { tool: createRequestBusinessAddressTool() },
      asset_upload: { tool: createRequestAssetUploadTool(ctx), ...(!(ctx.creativePhase || ctx.creativePhasePlanId || ctx.plan) && { why: "Only while building a campaign's ads." }) },
    },
  });
}
