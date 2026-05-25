/**
 * propose_creative_plan — discussion-only tool for proposal structure.
 *
 * Use this to lay out a structured proposal (ad count + angles + asset
 * mapping) for the user to react to in chat. The user reads the rationale,
 * pushes back if needed, and once aligned Blot calls confirm_creative_plan
 * to emit the actual approval card.
 *
 * Why discussion-only: the LLM thinks better when its proposal is captured
 * as structured output rather than freeform prose. The structure also flows
 * naturally into revise_creative_plan_structure as the prior state.
 *
 * Side effect — closes the `ad_count_confirmed` hard gap. Calling this tool
 * implies Blot has aligned with the user on the count (sub-phase A is done).
 * confirm_creative_plan refuses if this gap is still open, so the order is
 * enforced. The hard gap close is the gate, not the prompt.
 */

import { tool } from "ai";
import { z } from "zod";
import { verifyPlan, readPhaseStateOnly, patchPhaseState } from "./sharedHelpers";
import { closeHardGap, HARD_GAP_IDS } from "../phaseState";

export const angleProposalSchema = z.object({
  label: z.string().min(1),
  framework: z.string().optional(),
  awareness_level: z.enum(["unaware", "problem_aware", "solution_aware", "product_aware", "most_aware"]).optional(),
  ad_count_in_angle: z.number().int().min(1),
  rationale: z.string().min(10),
  voice_anchor_citations: z.array(z.string()).min(1)
    .describe("Which voice anchors back this angle — e.g. 'reviews:Alex 5★', 'past_winners:benefit-led', 'landing_page:hero'"),
});

export const assetMappingSchema = z.object({
  ad_index: z.number().int().min(0),
  asset_id: z.string().uuid().nullable(),
  reasoning: z.string(),
});

export const gapSchema = z.object({
  kind: z.enum(["asset_shortage", "aspect_ratio", "voice_data", "past_learnings", "budget_constraint"]),
  detail: z.string(),
  severity: z.enum(["info", "warn", "blocker"]),
});

export const creativePlanProposalSchema = z.object({
  plan_id: z.string().uuid(),
  rationale: z.string().min(20)
    .describe("Why this structure overall — what voice anchors, learnings, and constraints drove it"),
  ad_count: z.number().int().min(1).max(20),
  angles: z.array(angleProposalSchema).min(1).max(8),
  asset_mapping: z.array(assetMappingSchema),
  gaps: z.array(gapSchema).optional(),
});

export function createProposeCreativePlanTool(ctx) {
  const { supabase, userId } = ctx || {};
  return tool({
    description:
      "Propose a creative plan structure (ad count, angles, asset mapping) for discussion. " +
      "This does NOT emit an approval card or write the proposed_plan — it captures Blot's " +
      "thinking as structured output so the user can react. Cite voice anchors for every " +
      "angle. Call this ONLY after the user has explicitly agreed on the ad count. Calling " +
      "this closes the `ad_count_confirmed` hard gap. Iterate via revise_creative_plan_structure " +
      "if the user pushes back on angles; emit the actual card via confirm_creative_plan when aligned.",
    inputSchema: creativePlanProposalSchema,
    execute: async (input) => {
      console.log("[creativePhase:tool] propose_creative_plan", {
        plan_id: input.plan_id,
        ad_count: input.ad_count,
        angle_count: input.angles?.length,
        angles: input.angles?.map((a) => `${a.label} (${a.ad_count_in_angle})`),
        gaps_count: input.gaps?.length || 0,
      });

      // Close ad_count_confirmed gap. Best-effort — if supabase/userId aren't
      // wired (e.g. unit test), skip without failing the proposal.
      if (supabase && userId) {
        try {
          const auth = await verifyPlan(supabase, userId, input.plan_id);
          if (auth.ok) {
            const { phase } = await readPhaseStateOnly(supabase, userId, input.plan_id);
            const nextGaps = closeHardGap(phase.hard_gaps, HARD_GAP_IDS.AD_COUNT_CONFIRMED);
            await patchPhaseState(supabase, userId, input.plan_id, { hard_gaps: nextGaps });
            console.log("[creativePhase:tool] propose_creative_plan closed gap", {
              plan_id: input.plan_id, gap: HARD_GAP_IDS.AD_COUNT_CONFIRMED,
            });
          } else {
            console.warn("[creativePhase:tool] propose_creative_plan auth_failed", {
              plan_id: input.plan_id, error: auth.error,
            });
          }
        } catch (err) {
          console.warn("[creativePhase:tool] propose_creative_plan gap_close_failed", {
            plan_id: input.plan_id, error: err?.message,
          });
        }
      }

      return JSON.stringify({ ok: true, proposal: input });
    },
  });
}
