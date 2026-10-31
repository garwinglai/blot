/**
 * add_ad_to_campaign: the commit step for a new ad on a live campaign (step 3, propose_creative
 * renamed). Registered only with a campaign open.
 */
import { tool } from "ai";
import { createProposeCreativeTool } from "@/lib/ai/agents/analyst/tools/proposeCreative";

export function createAddAdToCampaignTool(ctx = {}) {
  const inner = createProposeCreativeTool(ctx);
  return tool({
    ...inner,
    description:
      "Add an ad the owner okayed to a live ad set, or start a new ad set with it (new_ad_set_name, a copy of ad_set_id's audience). "
      + "It does not make the ad: make it with make_ads first, then pass the image_id and copy that returned. "
      + "A single image takes image_id and headline, a carousel takes cards (2 to 10), a video takes video_asset_id from their library. "
      + "It puts up an approval card; adding an ad restarts the ad set's learning, which the card warns about.",
  });
}
