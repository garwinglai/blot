/**
 * confirm_creative_plan — lock the angle set and open the curate gear.
 *
 * Once the user signs off on the angle proposal in chat, Blot calls this to:
 *   1. Verify plan ownership
 *   2. Derive counts from the angles the user picked (the picked angles are
 *      the truth — no hard refuse on a count mismatch; we reconcile instead)
 *   3. Persist phase_state.proposed_plan + confirmed_counts
 *   4. Close `angles_confirmed` hard gap
 *   5. Seed the empty ad boxes (one per ad, tagged with its angle) and flip
 *      phase_state.status → "building"
 *
 * This does NOT kick a silent copy-only batch (the old model). Boxes are
 * seeded EMPTY so the image-first curate gear can fill them one creative at a
 * time — Blot generates image+copy with generate_creative, the user clicks
 * "Use this creative", and the box fills live. The generate-all gear
 * (generate_remaining_creatives) fills the rest in one go when the user is
 * happy with the direction.
 */

import { tool } from "ai";
import { z } from "zod";
import {
  verifyPlan, readPhaseStateOnly, patchPhaseState, resolvePlanId,
  loadDraft, writeDraft,
} from "./sharedHelpers";
import { closeHardGap, HARD_GAP_IDS, PHASE_STATUSES } from "../phaseState";
import { getPlanLandingUrl } from "@/lib/ads/plan/planAccessors";
import { angleProposalSchema, assetMappingSchema, gapSchema } from "./proposeCreativePlan";
import { seedCreativesFromAngles } from "../generation/seedCohort";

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
      "Lock in the agreed angle set and open the curate gear. Call this when the user has " +
      "signed off on your angle proposal in chat. The angles you pass are the truth — " +
      "counts are derived from them (angle_count = angles.length, ad_count = sum of " +
      "ad_count_in_angle), so pass exactly the angles + per-angle ad counts the user " +
      "settled on. Seeds the empty ad boxes (one per ad, tagged with its angle) and moves " +
      "to 'building'. Does NOT auto-generate — after this, start the curate gear: call " +
      "generate_creative to build the first ad's image+copy so the user can react. Your " +
      "reply for THIS turn should be brief and hand off to building the first creative.",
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

        // The picked angles are the source of truth. Derive counts from them
        // and reconcile confirmed_counts — never hard-refuse a mismatch (the
        // user's final pick wins, per the no-hard-blocks principle).
        const angleCount = input.angles.length;
        const adCount = input.angles.reduce(
          (s, a) => s + (Number.isInteger(a.ad_count_in_angle) ? a.ad_count_in_angle : 0),
          0,
        );
        if (adCount < 1) {
          return JSON.stringify({
            error: "no_ads_in_angles",
            hint: "Every angle needs a positive ad_count_in_angle. Set how many ads each picked angle gets.",
          });
        }
        const priorCounts = phase.confirmed_counts;
        if (priorCounts && (priorCounts.ad_count !== adCount || priorCounts.angle_count !== angleCount)) {
          console.log("[creativePhase:tool] confirm_creative_plan reconciling counts to picked angles", {
            plan_id: planId,
            prior: priorCounts,
            picked: { ad_count: adCount, angle_count: angleCount },
          });
        }

        const proposed_plan = {
          ad_count: adCount,
          angles: input.angles,
          asset_mapping: input.asset_mapping || [],
          rationale: input.rationale,
          gaps: input.gaps || [],
          budget_math_note: input.budget_math_note || null,
        };

        // Seed the empty boxes BEFORE flipping state, so the curate gear has
        // slots to bind into the moment building opens. Idempotent: only seed
        // when the cohort is empty (a re-confirm shouldn't wipe filled boxes).
        const planLandingUrl = getPlanLandingUrl(auth.plan?.plan_data) || null;
        const { creatives: existing, locked_state } = await loadDraft(supabase, userId, planId);
        if (!existing || existing.length === 0) {
          // Index the vision catalog by asset_id so seeding can stamp each
          // bound box with its image's ad_ready flag (drives use-as-is vs
          // generate in BUILDING).
          const visionByAssetId = {};
          for (const v of (phase.provided_images || [])) {
            if (v?.asset_id) visionByAssetId[v.asset_id] = v;
          }
          const seeded = seedCreativesFromAngles({ angles: input.angles, planLandingUrl, visionByAssetId });
          await writeDraft(supabase, userId, planId, seeded, locked_state);
          console.log("[creativePhase:tool] confirm_creative_plan seeded boxes", {
            plan_id: planId, seeded: seeded.length,
          });
        }

        // Persist proposed_plan + confirmed_counts, close angles gap, open building.
        const nextGaps = closeHardGap(phase.hard_gaps, HARD_GAP_IDS.ANGLES_CONFIRMED);
        await patchPhaseState(supabase, userId, planId, {
          proposed_plan,
          confirmed_counts: { ad_count: adCount, angle_count: angleCount },
          hard_gaps: nextGaps,
          status: PHASE_STATUSES.BUILDING,
        });
        console.log("[creativePhase:tool] confirm_creative_plan → building", {
          plan_id: planId,
          ad_count: adCount,
          angle_count: angleCount,
          closed_gap: HARD_GAP_IDS.ANGLES_CONFIRMED,
        });

        // Data only — no prose. The system prompt steers the same-turn reply
        // (hand off to building the first creative).
        return JSON.stringify({
          ok: true,
          status: "building",
          ad_count: adCount,
          angle_count: angleCount,
        });
      } catch (err) {
        console.error("[creativePhase:tool] confirm_creative_plan failed", { plan_id: planId, error: err?.message });
        return JSON.stringify({ error: err?.message || "confirm_failed" });
      }
    },
  });
}
