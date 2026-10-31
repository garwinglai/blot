/**
 * lock_creative_angles — the angle-lock step of the image-first creative phase.
 *
 * Blot strategizes angles freely in chat (same quality bar — anchor grounding,
 * distinct buyer_reason per angle, unique angle_strategy: angleProposalSchema is
 * reused verbatim) and calls this ONCE when it and the user are aligned on the
 * directions. This does NOT generate anything — it seeds the empty ad boxes
 * (one per ad, tagged with its angle) and moves the phase to "building", where
 * make_ads with action draft_ad fills one and generate-all
 * (make_ads with action draft_rest) fills the rest.
 *
 * Division of labor (CLAUDE.md "deterministic over AI"): the LLM owns the
 * creative STRATEGY (which angles). The ad COUNT is the plan's number — we
 * distribute it across the chosen angles deterministically so the seeded cohort
 * always matches the plan, never the LLM's arithmetic.
 */

import { tool } from "ai";
import { saveCreatives } from "@/lib/ads/cohortDraft/draftSave";
import { z } from "zod";
import { angleProposalSchema, assetMappingSchema, gapSchema } from "@/lib/ai/agents/blot/creativePhase/tools/proposeCreativePlan";
import {
  resolvePlanId, verifyPlan, readPhaseStateOnly, patchPhaseState, loadDraft, writeDraft, syncPlanCounts,
} from "@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers";
import { closeHardGap, HARD_GAP_IDS, PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { seedCreativesFromAngles, toBoxAngle } from "@/lib/ai/agents/blot/creativePhase/generation/seedCohort";
import { getPlanLandingUrl } from "@/lib/ads/plan/planAccessors";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";

/**
 * Spread `target` ads across the chosen angles. Honors the LLM's per-angle
 * split when it already sums to the plan's ad_count; otherwise distributes
 * evenly, handing the remainder to the earliest angles. Guarantees the seeded
 * cohort matches the plan.
 */
export function distributeAdsAcrossAngles(angles, target) {
  const n = angles.length;
  if (n === 0 || target <= 0) return angles;
  const providedSum = angles.reduce((s, a) => s + (Number(a.ad_count_in_angle) || 0), 0);
  if (providedSum === target) return angles;
  const base = Math.floor(target / n);
  const remainder = target - base * n;
  return angles.map((a, i) => ({ ...a, ad_count_in_angle: base + (i < remainder ? 1 : 0) }));
}

export function createLockCreativeAnglesTool(ctx) {
  const { supabase, userId } = ctx;

  return tool({
    description:
      "Lock in the creative angles. Call this once you and the user are aligned on the directions to test — each grounded in a real anchor from [ANCHORS], each owning a DISTINCT buyer reason and a UNIQUE angle_strategy. You don't need to nail the per-angle ad split: the plan's ad count is authoritative and gets distributed across your angles automatically. This seeds the empty ad boxes into the Creatives editor and opens the building step — it does NOT generate anything yet. Right after, offer to build them: make_ads with action draft_rest writes and draws every ad. Keep your reply for this turn brief ('Locked in. Want me to build them?').",
    inputSchema: z.object({
      rationale: z.string().min(20)
        .describe("Why this overall angle set — what anchors, learnings, and constraints drove it."),
      buyer_reason_map: z.string().min(40)
        .describe("STEP 0, written BEFORE the angles: the audience's real purchase drivers + top objections, then one line mapping each angle to the DISTINCT driver/objection it owns. Proves no two angles share a reason."),
      angles: z.array(angleProposalSchema).min(1).max(8),
      asset_mapping: z.array(assetMappingSchema).optional()
        .describe("Optional. Map specific ads to the user's shared asset_ids. Leave empty to assign while building."),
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

        // Seed the empty boxes BEFORE flipping state, so the curate gear has
        // slots to bind into the moment building opens.
        const planLandingUrl = getPlanLandingUrl(auth.plan?.plan_data) || null;
        const { creatives: existing } = await loadDraft(supabase, userId, planId);
        const hasCohort = Array.isArray(existing) && existing.length > 0;

        // TOP-UP, not a re-seed. A box added from the Ads page after the angles
        // were locked arrives with angle: null — nothing had agreed a direction
        // for it yet. This is the only route that records one, so a second call
        // here assigns the newly-agreed angles to those angle-less boxes instead
        // of no-op'ing. It never touches a box that already has an angle, so a
        // stray re-lock still can't rewrite settled work.
        const isTopUp = hasCohort && existing.some((c) => !c?.angle);
        if (!hasCohort) {
          const seeded = seedCreativesFromAngles({ angles, planLandingUrl });
          await writeDraft(supabase, userId, planId, seeded);
          console.log("[simple:lock_creative_angles] seeded boxes", { plan_id: planId, seeded: seeded.length });
        } else if (isTopUp) {
          // Fill in ad_index order so the angles land in the order Blot named
          // them; the last angle repeats if there are more boxes than angles.
          const openBoxes = existing
            .filter((c) => !c?.angle)
            .sort((a, b) => (a?.ad_index ?? 0) - (b?.ad_index ?? 0));
          const byIndex = new Map(
            openBoxes.map((c, i) => [c.ad_index, toBoxAngle(input.angles[Math.min(i, input.angles.length - 1)])]),
          );
          const next = existing.map((c) => (byIndex.has(c.ad_index) ? { ...c, angle: byIndex.get(c.ad_index) } : c));
          // Only the boxes given an angle are written; anything else edited meanwhile stays.
          await saveCreatives(supabase, userId, planId, next, { base: existing });
          console.log("[simple:lock_creative_angles] filled open boxes", {
            plan_id: planId, ad_indexes: [...byIndex.keys()],
          });
        }

        const { phase } = await readPhaseStateOnly(supabase, userId, planId);
        const nextGaps = closeHardGap(phase.hard_gaps, HARD_GAP_IDS.ANGLES_CONFIRMED);
        // A top-up agreed a direction for one box — it did NOT re-decide the
        // campaign's angle set. Overwriting proposed_plan / confirmed_counts with
        // this call's single angle would tell every downstream reader the test
        // shrank to one angle, so leave the set-level record alone.
        await patchPhaseState(supabase, userId, planId, {
          ...(isTopUp
            ? {}
            : { proposed_plan, confirmed_counts: { ad_count: planAdCount, angle_count: angles.length } }),
          hard_gaps: nextGaps,
          status: PHASE_STATUSES.BUILDING,
        });

        // Record the angle count Blot just decided back onto the plan. The plan
        // commits only the ad count, so until now the brief shows "angles TBD";
        // this writes the real number so the brief + budget math match exactly
        // what we're building. Best-effort — the cohort's confirmed_counts stays
        // live even if this write fails. Skipped on a top-up for the same reason
        // as above: one box's angle is not the campaign's angle count.
        if (!isTopUp) {
          await syncPlanCounts(supabase, userId, planId, auth.plan?.plan_data, {
            adCount: planAdCount,
            angleCount: angles.length,
          }).catch((err) => {
            console.warn("[simple:lock_creative_angles] plan-count sync failed", { plan_id: planId, error: err?.message });
          });
        }

        console.log("[simple:lock_creative_angles] → building", {
          plan_id: planId, ad_count: planAdCount, angle_count: angles.length, top_up: isTopUp,
        });

        return JSON.stringify({
          ok: true,
          status: "building",
          ad_count: planAdCount,
          angle_count: angles.length,
        });
      } catch (err) {
        console.error("[simple:lock_creative_angles] failed", { plan_id: planId, error: err?.message });
        return JSON.stringify({ error: err?.message || "lock_failed" });
      }
    },
  });
}
