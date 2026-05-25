/**
 * confirm_creative_plan — persist the agreed structure and kick off generation.
 *
 * Once the user verbally signs off on the proposal in chat, Blot calls this to:
 *   1. Verify plan ownership
 *   2. Refuse if `ad_count_confirmed` hard gap is still open — Blot must
 *      have called propose_creative_plan first (which closes that gap)
 *   3. Write phase_state.proposed_plan onto creative_cohort_drafts.locked_state
 *   4. Close `angles_confirmed` hard gap
 *   5. Call startGeneration — flips phase_state.status → "generating",
 *      stamps approved_plan_hash, kicks off runBatch in the background
 *
 * No intermediate ApprovalCard / awaiting_approval state — the user's verbal
 * confirmation in chat IS the gate. Generation starts immediately; CreativeTab
 * flips from HeroState to StagedView as runBatch populates rows. When runBatch
 * completes, it inserts a chat message ("ads are ready, click any to refine").
 */

import { tool } from "ai";
import { z } from "zod";
import { verifyPlan, readPhaseStateOnly, patchPhaseState } from "./sharedHelpers";
import { closeHardGap, isHardGapOpen, HARD_GAP_IDS } from "../phaseState";
import { creativePlanProposalSchema } from "./proposeCreativePlan";
import { startGeneration } from "../generation/startGeneration";

const confirmInputSchema = creativePlanProposalSchema.extend({
  budget_math_note: z.string().optional()
    .describe("If budget tier is constraining, summarize the tradeoff here so the card surfaces it"),
});

export function createConfirmCreativePlanTool(ctx) {
  const { supabase, userId } = ctx;
  return tool({
    description:
      "Persist the agreed creative plan structure and immediately start generation. " +
      "Call this when the user has verbally signed off on the proposal in chat (count + " +
      "angles + asset mapping). REFUSES if `ad_count_confirmed` hard gap is still open — " +
      "call propose_creative_plan first so the count gap closes. Closes `angles_confirmed`, " +
      "flips phase_state to 'generating', and kicks off the per-ad generation loop. The " +
      "CreativeTab UI auto-flips from empty state to the staged editor as ads populate. " +
      "After generation completes, a system-inserted chat message announces the ads are ready.",
    inputSchema: confirmInputSchema,
    execute: async (input) => {
      try {
        const auth = await verifyPlan(supabase, userId, input.plan_id);
        if (!auth.ok) {
          console.warn("[creativePhase:tool] confirm_creative_plan auth_failed", { plan_id: input.plan_id, error: auth.error });
          return JSON.stringify({ error: auth.error });
        }

        const { phase } = await readPhaseStateOnly(supabase, userId, input.plan_id);
        if (isHardGapOpen(phase.hard_gaps, HARD_GAP_IDS.AD_COUNT_CONFIRMED)) {
          console.warn("[creativePhase:tool] confirm_creative_plan refused — ad_count_confirmed still open", {
            plan_id: input.plan_id,
          });
          return JSON.stringify({
            error: "ad_count_not_confirmed",
            hint: "Call propose_creative_plan first. That closes the ad_count_confirmed hard gap, which gates this tool.",
          });
        }

        const proposed_plan = {
          ad_count: input.ad_count,
          angles: input.angles,
          asset_mapping: input.asset_mapping,
          rationale: input.rationale,
          gaps: input.gaps || [],
          budget_math_note: input.budget_math_note || null,
        };

        // Persist proposed_plan + close angles gap. startGeneration reads
        // phase.proposed_plan to know what to build, so this must complete
        // before we call it. We don't pre-flip status here — startGeneration
        // owns the flip to "generating" along with approved_plan_hash.
        const nextGaps = closeHardGap(phase.hard_gaps, HARD_GAP_IDS.ANGLES_CONFIRMED);
        await patchPhaseState(supabase, userId, input.plan_id, {
          proposed_plan,
          hard_gaps: nextGaps,
        });
        console.log("[creativePhase:tool] confirm_creative_plan persisted proposed_plan", {
          plan_id: input.plan_id,
          ad_count: proposed_plan.ad_count,
          angle_count: proposed_plan.angles?.length,
          closed_gap: HARD_GAP_IDS.ANGLES_CONFIRMED,
        });

        const gen = await startGeneration({
          supabase, userId, planId: input.plan_id,
        });
        if (!gen.ok) {
          console.error("[creativePhase:tool] confirm_creative_plan startGeneration failed", {
            plan_id: input.plan_id, error: gen.error,
          });
          return JSON.stringify({ error: gen.error || "generation_start_failed" });
        }

        return JSON.stringify({
          ok: true,
          ad_count: proposed_plan.ad_count,
          batch_id: gen.batch_id,
          message: `Generation started for ${proposed_plan.ad_count} ads across ${proposed_plan.angles?.length || 0} angles. The creative editor will populate as each ad finishes.`,
        });
      } catch (err) {
        console.error("[creativePhase:tool] confirm_creative_plan failed", { plan_id: input.plan_id, error: err?.message });
        return JSON.stringify({ error: err?.message || "confirm_failed" });
      }
    },
  });
}
