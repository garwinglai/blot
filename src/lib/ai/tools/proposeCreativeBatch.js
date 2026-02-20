/**
 * propose_creative_batch tool — Phase 2 Creative & Strategy Engine.
 * Runs after draft confirmation; generates hooks, headlines, copy, CTAs via generateObject.
 * Writes to creative_experiments, returns creative_batch_summary for approval card.
 */

import { tool } from "ai";
import { z } from "zod";
import { runCreativeBatchForDraft } from "@/lib/ads/creative/runCreativeBatchForDraft";
import { buildBrandKit } from "@/lib/brand";

export function createProposeCreativeBatchTool(context) {
  const { supabase, userId, brandKit } = context;

  return tool({
    description:
      "Propose a creative batch (hooks, headlines, primary text, CTAs) for a confirmed campaign draft. " +
      "Use when: user has confirmed a campaign draft and asks to 'generate different creatives', 'try another angle', or 'regenerate ad copy'. " +
      "Normally creatives are auto-generated after draft approval; this tool is for regenerating.",
    inputSchema: z.object({
      draft_id: z.string().uuid().describe("UUID of the confirmed campaign_drafts row"),
      reason: z.string().optional(),
    }),
    execute: async (args) => {
      if (!supabase || !userId) {
        return JSON.stringify({ error: "Authentication required" });
      }

      let kit = brandKit;
      if (!kit) kit = await buildBrandKit(supabase, userId);

      try {
        const result = await runCreativeBatchForDraft({
          supabase,
          userId,
          draftId: args.draft_id,
          brandKit: kit,
        });
        if (!result) {
          return JSON.stringify({
            error: "Draft not found or not confirmed. Creative batch requires an approved campaign draft.",
          });
        }
        return JSON.stringify({
          ...result,
          reason: args.reason || "Creative batch ready for review.",
        });
      } catch (err) {
        console.error("[proposeCreativeBatch]", err);
        return JSON.stringify({ error: err.message || "Creative generation failed" });
      }
    },
  });
}
