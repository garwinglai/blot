/**
 * generate_creatives — the ONE creative-phase output in the "bring the LLM
 * back" path. The conversational analog of propose_plan_document.
 *
 * The gated creative flow (confirm_counts → propose_creative_plan →
 * confirm_creative_plan) is collapsed into this single tool. Blot strategizes
 * angles freely in chat — same quality bar (anchor grounding, distinct
 * buyer_reason per angle, unique angle_strategy: the angleProposalSchema is
 * reused verbatim) — and calls this once it and the user are aligned.
 *
 * What it drops vs. the gated flow: the count re-confirmation (ad_count is
 * settled at plan time, read straight from plan_data) and the angle/count
 * validation gates. What it keeps: the exact proposed_plan shape runBatch
 * consumes + startGeneration's background generation + the bridge to Meta.
 *
 * Division of labor (CLAUDE.md "deterministic over AI"): the LLM owns the
 * creative STRATEGY (which angles, grounded in which anchors). The ad COUNT is
 * the plan's number — we distribute it across the chosen angles deterministically
 * so the cohort always seeds the right number of rows, never the LLM's arithmetic.
 */

import { tool } from "ai";
import { z } from "zod";
import { angleProposalSchema, assetMappingSchema, gapSchema } from "@/lib/ai/agents/blot/creativePhase/tools/proposeCreativePlan";
import { resolvePlanId, verifyPlan, patchPhaseState } from "@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers";
import { startGeneration } from "@/lib/ai/agents/blot/creativePhase/generation/startGeneration";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";

/**
 * Spread `target` ads across the chosen angles. Honors the LLM's per-angle
 * split when it already sums to the plan's ad_count; otherwise distributes
 * evenly, handing the remainder to the earliest angles (matches the gated
 * flow's per-angle default). Guarantees the seeded cohort matches the plan.
 */
function distributeAdsAcrossAngles(angles, target) {
  const n = angles.length;
  if (n === 0 || target <= 0) return angles;
  const providedSum = angles.reduce((s, a) => s + (Number(a.ad_count_in_angle) || 0), 0);
  if (providedSum === target) return angles;
  const base = Math.floor(target / n);
  const remainder = target - base * n;
  return angles.map((a, i) => ({ ...a, ad_count_in_angle: base + (i < remainder ? 1 : 0) }));
}

export function createSimpleGenerateCreativesTool(ctx) {
  const { supabase, userId, brandKit } = ctx;

  return tool({
    description:
      "Generate the ads. Call this once you and the user are aligned on the creative directions. Pass the angles you'll test — each grounded in a real anchor from [ANCHORS], each owning a DISTINCT buyer reason and a UNIQUE angle_strategy. You don't need to nail the per-angle ad split: the plan's ad count is authoritative and gets distributed across your angles automatically. This seeds the ads into the Creatives editor and generates the copy in the background — the editor fills in as each ad lands. Keep your reply for this turn brief ('building them now — they'll appear in the editor as each lands'). After they land, refine per-ad on request.",
    inputSchema: z.object({
      rationale: z.string().min(20)
        .describe("Why this overall angle set — what anchors, learnings, and constraints drove it."),
      buyer_reason_map: z.string().min(40)
        .describe("STEP 0, written BEFORE the angles: the audience's real purchase drivers + top objections, then one line mapping each angle to the DISTINCT driver/objection it owns. Proves no two angles share a reason."),
      angles: z.array(angleProposalSchema).min(1).max(8),
      asset_mapping: z.array(assetMappingSchema).optional()
        .describe("Optional. Map specific ads to the user's shared asset_ids. Leave empty to let generation assign automatically."),
      gaps: z.array(gapSchema).optional(),
    }),
    execute: async (input) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;
      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });

        // ad_count is settled at plan time — read it straight from the plan, no
        // re-confirmation. Fall back to the LLM's split, then the angle count.
        const { adCount } = getAdAndAngleCounts(auth.plan.plan_data);
        const llmSum = input.angles.reduce((s, a) => s + (Number(a.ad_count_in_angle) || 0), 0);
        const planAdCount = adCount > 0 ? adCount : (llmSum > 0 ? llmSum : input.angles.length);
        const angles = distributeAdsAcrossAngles(input.angles, planAdCount);

        const proposed_plan = {
          ad_count: planAdCount,
          angles,
          asset_mapping: input.asset_mapping || [],
          rationale: input.rationale,
          gaps: input.gaps || [],
          budget_math_note: null,
        };

        await patchPhaseState(supabase, userId, planId, { proposed_plan });
        console.log("[simple:generate_creatives] persisted proposed_plan", {
          plan_id: planId, ad_count: planAdCount, angle_count: angles.length,
        });

        const gen = await startGeneration({ supabase, userId, planId, brandKit: brandKit || null });
        if (!gen.ok) {
          console.error("[simple:generate_creatives] startGeneration failed", { plan_id: planId, error: gen.error });
          return JSON.stringify({ error: gen.error || "generation_start_failed" });
        }

        return JSON.stringify({
          ok: true,
          ad_count: planAdCount,
          angle_count: angles.length,
          batch_id: gen.batch_id,
        });
      } catch (err) {
        console.error("[simple:generate_creatives] failed", { plan_id: planId, error: err?.message });
        return JSON.stringify({ error: err?.message || "generate_failed" });
      }
    },
  });
}
