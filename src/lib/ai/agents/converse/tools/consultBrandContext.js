/**
 * consult_brand_context — read-only tool for CONVERSE and PLAN modes.
 * Returns the user's full brand kit for copy generation and creative direction.
 */

import { tool } from "ai";
import { z } from "zod";
import { loadBusinessContext } from "@/services/brand/businessContext";

export function createConsultBrandContextTool(context) {
  const { brandKit, supabase } = context;

  return tool({
    description:
      "Get what is on file about the business: what it is, what is true about it (Business Context), " +
      "the buyer, the voice, words to avoid, off-limits topics, the website, logo, brand color and shared images.",
    inputSchema: z.object({
      include_assets: z.boolean().default(true)
        .describe("Include asset URLs. Set false if only need brand identity."),
    }),
    execute: async ({ include_assets }) => {
      try {
        if (!brandKit) {
          return JSON.stringify({
            error: "No brand kit found.",
            suggestion: "Set up your brand kit in Settings to get personalized creative.",
          });
        }

        const kit = include_assets ? brandKit : { ...brandKit, assets: [] };
        const brandContext = await loadBusinessContext({ supabase, kit, images: true });

        if (!brandContext) {
          return JSON.stringify({
            error: "Brand kit is empty.",
            suggestion: "Add your business details in Settings > Brand Kit.",
          });
        }

        return JSON.stringify({ brand_context: brandContext });
      } catch (err) {
        return JSON.stringify({ error: err.message || "Failed to load brand kit" });
      }
    },
  });
}
