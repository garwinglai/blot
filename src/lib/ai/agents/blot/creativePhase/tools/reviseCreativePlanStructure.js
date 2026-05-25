/**
 * revise_creative_plan_structure — iterate on a prior proposal.
 *
 * When the user pushes back ("8 ads not 6", "drop the social proof angle"),
 * Blot reads the prior proposal from chat history and emits a revised
 * version through this tool. Same schema as propose_creative_plan; the
 * separate tool name signals "this is a revision, not a fresh proposal" so
 * the chat UI can show diff affordances if useful.
 *
 * No DB writes. Confirm card is still emitted via confirm_creative_plan.
 */

import { tool } from "ai";
import { creativePlanProposalSchema } from "./proposeCreativePlan";

export function createReviseCreativePlanStructureTool() {
  return tool({
    description:
      "Revise a previously-proposed creative plan structure in response to user feedback. " +
      "Use when the user wants different ad count, different angles, or different asset " +
      "mapping than your last proposal. Include the same fields as propose_creative_plan. " +
      "Mention what changed and why in the rationale.",
    inputSchema: creativePlanProposalSchema,
    execute: async (input) => {
      console.log("[creativePhase:tool] revise_creative_plan_structure", {
        plan_id: input.plan_id,
        ad_count: input.ad_count,
        angle_count: input.angles?.length,
      });
      return JSON.stringify({ ok: true, revised_proposal: input });
    },
  });
}
