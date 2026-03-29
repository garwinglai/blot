/**
 * AI tool: generate text creative brief + render visual ad variations.
 * Combines runCreativeBatchForDraft (text) with renderCreativeBatch (visual).
 */

import { tool } from "ai";
import { z } from "zod";
import { runCreativeBatchForDraft } from "@/lib/ads/creative/runCreativeBatchForDraft";
import { renderCreativeBatch } from "@/services/creative/renderCreativeBatch";

export function createProposeCreativeBatchTool(context) {
  const { supabase, userId, brandKit } = context;

  return tool({
    description:
      "Generate ad creatives for a confirmed campaign draft. Produces text copy (hooks, headlines, CTAs) and renders visual ad variations using brand-matched templates. Returns ad image URLs for review.",
    inputSchema: z.object({
      draftId: z.string().describe("Campaign draft ID to generate creatives for"),
      awarenessOverride: z
        .enum(["unaware", "problem_aware", "solution_aware", "product_aware", "most_aware"])
        .optional()
        .describe("Override audience awareness level"),
    }),
    execute: async ({ draftId, awarenessOverride }) => {
      // Step 1: Generate text creative brief
      const textResult = await runCreativeBatchForDraft({
        supabase, userId, draftId, brandKit, awarenessOverride,
      });

      if (!textResult) {
        return "Could not generate creative brief. Ensure the draft exists and has status 'confirm'.";
      }

      // Step 2: Render visual variations
      const renderResult = await renderCreativeBatch({
        supabase, userId, experimentId: textResult.experiment_id, brandKit,
      });

      if (!renderResult.ads.length) {
        const summary = textResult.creative_batch_summary;
        return `Creative copy generated (angle: ${summary.angle_name}) but no visual renders succeeded. ${renderResult.warnings.join(". ")}`;
      }

      const adList = renderResult.ads
        .map((ad, i) => `${i + 1}. ${ad.templateKey} — "${ad.hookText?.slice(0, 50)}..."`)
        .join("\n");

      return `Generated ${renderResult.totalPassed} ad variations (${renderResult.totalRendered} rendered, ${renderResult.totalPassed} passed quality gates).\n\n${adList}\n\nReview the ads and approve, edit, or skip each one.`;
    },
  });
}
