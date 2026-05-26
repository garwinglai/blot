/**
 * revise_creative_plan_structure — iterate on a prior angle proposal.
 *
 * When the user pushes back ("drop the social proof angle, replace with
 * urgency", "rework the hook angle to lean on the reviews"), Blot reads the
 * prior proposal from chat history and emits a revised version through this
 * tool. Same schema and same precheck as propose_creative_plan — the
 * separate tool name signals "this is a revision" so the chat UI can show
 * diff affordances if useful.
 *
 * No DB writes, no gap closes. Counts come from confirmed_counts on
 * phase_state — if the user wants to change the counts, they need to go
 * back to Phase 1 (the count gap is already closed, so this is a re-open
 * situation; today we handle that by having Blot acknowledge and call
 * confirm_counts again to update the locked counts).
 */

import { tool } from "ai";
import { verifyPlan, readPhaseStateOnly, resolvePlanId } from "./sharedHelpers";
import { isHardGapOpen, HARD_GAP_IDS } from "../phaseState";
import { creativePlanProposalSchema } from "./proposeCreativePlan";

export function createReviseCreativePlanStructureTool(ctx) {
  const { supabase, userId } = ctx || {};
  return tool({
    description:
      "Revise a previously-proposed angle set in response to user feedback. Use when the " +
      "user wants different angles or different asset mapping than your last proposal. " +
      "Same fields as propose_creative_plan. Mention what changed and why in the rationale. " +
      "Refuses with the same checks as propose: counts_confirmed must be closed, and the " +
      "angles must match the user's confirmed_counts.",
    inputSchema: creativePlanProposalSchema,
    execute: async (input) => {
      console.log("[creativePhase:tool] revise_creative_plan_structure", {
        angle_count: input.angles?.length,
      });

      if (!supabase || !userId) {
        return JSON.stringify({ ok: true, revised_proposal: input });
      }

      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;

      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });

        const { phase } = await readPhaseStateOnly(supabase, userId, planId);
        if (isHardGapOpen(phase.hard_gaps, HARD_GAP_IDS.COUNTS_CONFIRMED)) {
          return JSON.stringify({
            error: "counts_not_confirmed",
            hint: "Counts must be locked before revising angles.",
          });
        }
        const counts = phase.confirmed_counts;
        if (counts && input.angles.length < counts.angle_count) {
          // Revisions follow the same oversupply contract as propose — the
          // user is still picking from a buffet, sum check happens at confirm.
          return JSON.stringify({
            error: "undersupply",
            hint: `User confirmed ${counts.angle_count} angles. Revision must offer AT LEAST that many — ideally up to ${Math.min(counts.angle_count * 2, 8)}.`,
          });
        }
      } catch (err) {
        console.warn("[creativePhase:tool] revise_creative_plan_structure precheck threw", {
          plan_id: planId, error: err?.message,
        });
      }

      return JSON.stringify({ ok: true, revised_proposal: input });
    },
  });
}
