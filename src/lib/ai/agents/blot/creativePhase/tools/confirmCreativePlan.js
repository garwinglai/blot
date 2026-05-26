/**
 * confirm_creative_plan — Phase 2 completion + Phase 3 kickoff.
 *
 * Once the user verbally signs off on the angle proposal in chat, Blot
 * calls this to:
 *   1. Verify plan ownership
 *   2. Refuse if `counts_confirmed` hard gap is still open (Phase 1 not done)
 *   3. Validate the supplied angles match the user's confirmed_counts
 *      (count of angles + sum of ad_count_in_angle)
 *   4. Persist phase_state.proposed_plan with the agreed angles
 *   5. Close `angles_confirmed` hard gap
 *   6. Call startGeneration — flips phase_state.status → "generating",
 *      stamps approved_plan_hash, kicks off runBatch in the background
 *
 * No intermediate ApprovalCard / awaiting_approval state — the user's
 * verbal confirmation in chat IS the gate. CreativeTab auto-flips as ads
 * populate. When runBatch completes, it inserts a chat message ("ads ready,
 * review the editor").
 */

import { tool } from "ai";
import { z } from "zod";
import { verifyPlan, readPhaseStateOnly, patchPhaseState, resolvePlanId } from "./sharedHelpers";
import { closeHardGap, isHardGapOpen, HARD_GAP_IDS } from "../phaseState";
import { angleProposalSchema, assetMappingSchema, gapSchema } from "./proposeCreativePlan";
import { startGeneration } from "../generation/startGeneration";

const confirmInputSchema = z.object({
  rationale: z.string().min(20)
    .describe("Why this final angle set — reiterate what voice anchors and constraints drove it"),
  angles: z.array(angleProposalSchema).min(1).max(8),
  asset_mapping: z.array(assetMappingSchema).optional()
    .describe("Optional. Leave empty to let generation assign assets automatically."),
  gaps: z.array(gapSchema).optional(),
  budget_math_note: z.string().optional()
    .describe("If budget tier is constraining, summarize the tradeoff here so the user sees it"),
});

export function createConfirmCreativePlanTool(ctx) {
  const { supabase, userId } = ctx;
  return tool({
    description:
      "Lock in the agreed angle set and kick off generation. Call this when the user has " +
      "verbally signed off on your angle proposal in chat. REFUSES if `counts_confirmed` is " +
      "still open or if the supplied angles don't match the user's confirmed_counts (angle " +
      "count + sum of ad_count_in_angle). Closes `angles_confirmed`, flips phase_state to " +
      "'generating', kicks off the per-ad generation loop. CreativeTab auto-fills as ads " +
      "complete. A system message announces completion in chat — your reply for THIS turn " +
      "should be brief ('generating now, the editor will fill in as each ad lands').",
    inputSchema: confirmInputSchema,
    execute: async (input) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;
      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) {
          console.warn("[creativePhase:tool] confirm_creative_plan auth_failed", { plan_id: planId, error: auth.error });
          return JSON.stringify({ error: auth.error });
        }

        const { phase } = await readPhaseStateOnly(supabase, userId, planId);
        if (isHardGapOpen(phase.hard_gaps, HARD_GAP_IDS.COUNTS_CONFIRMED)) {
          console.warn("[creativePhase:tool] confirm_creative_plan refused — counts_confirmed still open", { plan_id: planId });
          return JSON.stringify({
            error: "counts_not_confirmed",
            hint: "Phase 1 must finish first — call confirm_counts after the user agrees on ad/angle counts, then propose angles, then confirm.",
          });
        }

        const counts = phase.confirmed_counts;
        if (!counts) {
          return JSON.stringify({
            error: "confirmed_counts_missing",
            hint: "phase_state.confirmed_counts is null even though counts_confirmed is closed. Re-call confirm_counts.",
          });
        }
        if (input.angles.length !== counts.angle_count) {
          return JSON.stringify({
            error: "angle_count_mismatch",
            hint: `User confirmed ${counts.angle_count} angles but confirmation has ${input.angles.length}.`,
          });
        }
        const adSum = input.angles.reduce((s, a) => s + a.ad_count_in_angle, 0);
        if (adSum !== counts.ad_count) {
          return JSON.stringify({
            error: "ad_count_sum_mismatch",
            hint: `User confirmed ${counts.ad_count} ads but the angles sum to ${adSum}.`,
          });
        }

        const proposed_plan = {
          ad_count: counts.ad_count,
          angles: input.angles,
          asset_mapping: input.asset_mapping || [],
          rationale: input.rationale,
          gaps: input.gaps || [],
          budget_math_note: input.budget_math_note || null,
        };

        // Persist proposed_plan + close angles gap. startGeneration owns
        // the status flip to "generating" + approved_plan_hash stamp.
        const nextGaps = closeHardGap(phase.hard_gaps, HARD_GAP_IDS.ANGLES_CONFIRMED);
        await patchPhaseState(supabase, userId, planId, {
          proposed_plan,
          hard_gaps: nextGaps,
        });
        console.log("[creativePhase:tool] confirm_creative_plan persisted proposed_plan", {
          plan_id: planId,
          ad_count: proposed_plan.ad_count,
          angle_count: proposed_plan.angles?.length,
          closed_gap: HARD_GAP_IDS.ANGLES_CONFIRMED,
        });

        const gen = await startGeneration({
          supabase, userId, planId,
        });
        if (!gen.ok) {
          console.error("[creativePhase:tool] confirm_creative_plan startGeneration failed", {
            plan_id: planId, error: gen.error,
          });
          return JSON.stringify({ error: gen.error || "generation_start_failed" });
        }

        // Data only — no prose. The system prompt steers the same-turn reply.
        return JSON.stringify({
          ok: true,
          ad_count: proposed_plan.ad_count,
          angle_count: proposed_plan.angles?.length || 0,
          batch_id: gen.batch_id,
        });
      } catch (err) {
        console.error("[creativePhase:tool] confirm_creative_plan failed", { plan_id: planId, error: err?.message });
        return JSON.stringify({ error: err?.message || "confirm_failed" });
      }
    },
  });
}
