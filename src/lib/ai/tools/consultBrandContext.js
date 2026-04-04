/**
 * consult_brand_context — read-only tool for CONVERSE and PLAN modes.
 * Returns the user's full brand kit for copy generation and creative direction.
 */

import { tool } from "ai";
import { z } from "zod";
import { formatBrandKitAsContext } from "@/services/data-context";

export function createConsultBrandContextTool(context) {
  const { brandKit } = context;

  return tool({
    description:
      "Get the user's full brand kit: business name, industry, description, " +
      "target audience, brand voice, value props, colors, typography, " +
      "visual style, logo, and assets.",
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
        const brandContext = formatBrandKitAsContext(kit);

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
