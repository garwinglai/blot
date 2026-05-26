/**
 * confirm_counts — Phase 1 gate closer.
 *
 * Blot's very first turn in the creative phase surfaces the plan's intended
 * ad + angle counts in plain prose ("the plan will test N angles and M ads,
 * does that work?"). The user either accepts or asks for different numbers.
 * Once the user verbally agrees, Blot calls this tool with the final pair
 * to:
 *   1. Close the `counts_confirmed` hard gap
 *   2. Persist `phase_state.confirmed_counts = { ad_count, angle_count }`
 *      — downstream tools (propose_creative_plan, runBatch) read this as
 *      ground truth, not the plan's reconciliation
 *
 * This tool intentionally does NOT touch angles, assets, or generation.
 * Those are Phase 2/3 concerns. Calling it commits the user's chosen
 * numbers and unlocks the angle-proposal sub-phase.
 *
 * Refuse path: malformed counts (zero/negative/non-integer) are rejected
 * so Blot can re-ask rather than persist garbage. Re-calling with new
 * values is allowed — the user can revise upward before angles open.
 */

import { tool } from "ai";
import { z } from "zod";
import { verifyPlan, readPhaseStateOnly, patchPhaseState, resolvePlanId } from "./sharedHelpers";
import { closeHardGap, HARD_GAP_IDS } from "../phaseState";

export function createConfirmCountsTool(ctx) {
  const { supabase, userId } = ctx || {};
  return tool({
    description:
      "Phase 1 completion: persist the user's confirmed ad_count + angle_count and close " +
      "the `counts_confirmed` hard gap. Call this ONLY when the user has explicitly agreed " +
      "(or stated different numbers they want). DO NOT call before the user has reacted to " +
      "the plan's intended counts in chat. After this tool fires, the angle proposal " +
      "sub-phase opens — but DO NOT propose angles in the same turn as this call; let the " +
      "user see the count-confirmed acknowledgement first.",
    inputSchema: z.object({
      ad_count: z.number().int().min(1).max(20)
        .describe("Total number of ad creatives the user agreed to test"),
      angle_count: z.number().int().min(1).max(8)
        .describe("Number of distinct angles the user agreed to test"),
    }),
    execute: async (input) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;
      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) {
          console.warn("[creativePhase:tool] confirm_counts auth_failed", { plan_id: planId, error: auth.error });
          return JSON.stringify({ error: auth.error });
        }

        if (input.ad_count < input.angle_count) {
          return JSON.stringify({
            error: "ad_count_below_angle_count",
            hint: `ad_count (${input.ad_count}) must be >= angle_count (${input.angle_count}). Each angle needs at least one ad. Re-ask the user.`,
          });
        }

        const { phase } = await readPhaseStateOnly(supabase, userId, planId);
        const nextGaps = closeHardGap(phase.hard_gaps, HARD_GAP_IDS.COUNTS_CONFIRMED);
        await patchPhaseState(supabase, userId, planId, {
          hard_gaps: nextGaps,
          confirmed_counts: {
            ad_count: input.ad_count,
            angle_count: input.angle_count,
          },
        });
        console.log("[creativePhase:tool] confirm_counts persisted", {
          plan_id: planId,
          ad_count: input.ad_count,
          angle_count: input.angle_count,
          closed_gap: HARD_GAP_IDS.COUNTS_CONFIRMED,
        });
        // Return data only — no prose. The model otherwise tends to echo
        // any "message" field verbatim. System prompt steers wording.
        return JSON.stringify({
          ok: true,
          confirmed_counts: { ad_count: input.ad_count, angle_count: input.angle_count },
        });
      } catch (err) {
        console.error("[creativePhase:tool] confirm_counts failed", { plan_id: planId, error: err?.message });
        return JSON.stringify({ error: err?.message || "confirm_counts_failed" });
      }
    },
  });
}
