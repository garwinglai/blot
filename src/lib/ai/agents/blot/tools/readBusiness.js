/**
 * read_business: what is on file about the business and its products (step 3, one tool for five).
 */
import { mergeTool } from "./mergeTool";
import { createConsultBrandContextTool } from "@/lib/ai/agents/converse/tools/consultBrandContext";
import { createConsultProductCatalogTool } from "@/lib/ai/agents/converse/tools/consultProductCatalog";
import { createDrilldownTools } from "@/lib/ai/agents/strategist/tools/drilldownTools";
import { inCampaignFlow } from "@/lib/ads/campaignFlow/phase";

// While a campaign is being set up, its research reads the product's history, and a second read could
// disagree with the one the strategy stands on (measured 2026-10-02). The catalog itself stays open:
// ⚠️ HOLDING IT STRANDED THE PRODUCT STEP (yardstick step 3, 2026-10-31). Blot looked the product up
// to save the owner's price, was told the research had read it (it had not run yet), and asked the
// owner to re-pick the product for six turns. Reading an id and a price can disagree with nothing.
const RESEARCHED = "This campaign's research reads the product's history. Use [RESEARCH] once it is there.";

export function createReadBusinessTool(ctx = {}) {
  const building = inCampaignFlow(ctx.campaignPhase);
  const drill = createDrilldownTools(ctx);
  const held = (t) => (building ? { why: RESEARCHED } : { tool: t });
  return mergeTool({
    description:
      "Read what is on file about the business. "
      + "brand: what it is, its facts, buyer, voice, words to avoid, off-limits, website, logo, color and shared images. "
      + "products: the catalog, one product in full by product_id (from [MENTIONS] or [ACTIVE PRODUCT]) or by product_name, or all of them with compare_all. "
      + "winning_angles: hook angles that won in this product's past campaigns. "
      + "cohort: repeat rate and lifetime value of this product's buyers, from Shopify orders. "
      + "Look things up here instead of asking the owner.",
    actions: {
      brand: { tool: createConsultBrandContextTool(ctx) },
      products: { tool: createConsultProductCatalogTool(ctx) },
      winning_angles: held(drill.get_past_winning_angles),
      cohort: held(drill.get_product_cohort_metrics),
    },
  });
}
