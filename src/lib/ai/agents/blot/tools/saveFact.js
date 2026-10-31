/**
 * save_fact: write down what the owner told you about their business (step 3, one tool for four).
 */
import { mergeTool } from "./mergeTool";
import { createSaveProductDetailsTool } from "@/lib/ai/agents/blot/simple/saveProductDetails";
import { createSaveMarketPreferencesTool } from "@/lib/ai/agents/blot/simple/saveMarketPreferences";
import { createSavePeoplePreferenceTool } from "@/lib/ai/agents/blot/simple/savePeoplePreference";
import { createSaveProofPointTool } from "@/lib/ai/agents/blot/simple/saveProofPoint";

export function createSaveFactTool(ctx = {}) {
  return mergeTool({
    description:
      "Save something the owner told you, so Blot stops asking and every later number and ad uses it. "
      + "This writes their data: save only what they actually said, and for product numbers only after they agreed to save it in a later message than your ask. "
      + "product: margin, order value, price, cost, type or URL for a catalog product (product_id from the catalog). "
      + "market: whether their prices include tax and at what rate, and the language for ad copy. "
      + "people: whether Blot may generate a person for ads when they have no photo of a real one. "
      + "proof: a credential they can stand behind (customer count, a customer they may name, certification, award, review score, measured result), which ads may then state word for word.",
    actions: {
      product: { tool: createSaveProductDetailsTool(ctx) },
      market: { tool: createSaveMarketPreferencesTool(ctx) },
      people: { tool: createSavePeoplePreferenceTool(ctx) },
      proof: { tool: createSaveProofPointTool(ctx) },
    },
  });
}
