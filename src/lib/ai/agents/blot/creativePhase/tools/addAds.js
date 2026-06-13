/**
 * add_ads — force-more path. The user wants MORE ad creatives than the plan's
 * ad count (e.g. they shared 5 finished ads but the plan tests 4).
 *
 * More ads splits the same budget thinner, so this is a plan change that needs
 * the user's explicit say-so (the prompt gates the call on confirmation). When
 * called, it:
 *   1. Appends `count` NEW empty boxes to the cohort — existing ads are never
 *      touched or regenerated, the new boxes are added on top.
 *   2. Inherits the angle steering from an existing angle (angle_label) so the
 *      new ads belong to a real angle, not a blank one.
 *   3. Optionally binds the user's extra shared images to the new boxes (with
 *      ad_ready from the vision catalog) so BUILDING can use them as-is.
 *   4. Raises confirmed_counts.ad_count and the plan's canonical ad count so
 *      the plan brief + budget math stay in sync.
 *
 * Returns data only — the system prompt steers the reply (tell the user the
 * budget now spreads across more ads, then build the extras).
 */

import { tool } from "ai";
import { z } from "zod";
import {
  verifyPlan, readPhaseStateOnly, patchPhaseState, resolvePlanId,
  loadDraft, writeDraft,
} from "./sharedHelpers";
import { PHASE_STATUSES } from "../phaseState";
import { makeBlankCreative } from "@/lib/ads/cohortDraft/cohortDraftShape";
import { getPlanLandingUrl } from "@/lib/ads/plan/planAccessors";

const addAdsInputSchema = z.object({
  count: z.number().int().min(1).max(10)
    .describe("How many NEW ad boxes to add on top of the existing set."),
  angle_label: z.string().optional()
    .describe("The existing angle these new ads extend (match a box's angle label). Omit to inherit the first angle."),
  provided_image_asset_ids: z.array(z.string()).optional()
    .describe("Optional asset_id(s) of the user's extra shared images to bind to the new boxes, in order. Use ids from the vision catalog; bind an ad-ready image so the box uses it as-is."),
  new_angle: z.boolean().optional()
    .describe("True only if these ads form a brand-new angle (not extending an existing one) — bumps the angle count too."),
});

export function createAddAdsTool(ctx) {
  const { supabase, userId } = ctx;
  return tool({
    description:
      "Raise the plan's ad count and append NEW empty ad boxes — the force-more path for when the user " +
      "explicitly wants MORE ads than the plan tests (e.g. they have extra finished ads to run). NEVER call " +
      "this without explicit user confirmation: more ads splits the same budget thinner, so it's a real plan " +
      "change. Existing ads are untouched and never regenerated — this only adds on top. Inherits the angle " +
      "from angle_label; optionally binds the user's extra images to the new boxes so they can be used as-is.",
    inputSchema: addAdsInputSchema,
    execute: async ({ count, angle_label, provided_image_asset_ids, new_angle }) => {
      const resolved = resolvePlanId(ctx);
      if (resolved.error) return resolved.error;
      const planId = resolved.planId;
      try {
        const auth = await verifyPlan(supabase, userId, planId);
        if (!auth.ok) return JSON.stringify({ error: auth.error });

        const { phase } = await readPhaseStateOnly(supabase, userId, planId);
        const { creatives: existing, locked_state } = await loadDraft(supabase, userId, planId);
        const current = Array.isArray(existing) ? existing : [];
        if (current.length === 0) {
          return JSON.stringify({
            error: "no_boxes_yet",
            hint: "Lock the angles with confirm_creative_plan first — add_ads only extends an existing set.",
          });
        }

        // Inherit the angle steering from the named angle (or the first box).
        const wanted = angle_label ? String(angle_label).trim().toLowerCase() : null;
        const sourceBox =
          (wanted && current.find((c) => c?.angle?.label && String(c.angle.label).trim().toLowerCase() === wanted)) ||
          current[0];
        const angle = sourceBox?.angle || null;

        // Index the vision catalog so bound images carry their ad_ready flag.
        const visionByAssetId = {};
        for (const v of (phase.provided_images || [])) {
          if (v?.asset_id) visionByAssetId[v.asset_id] = v;
        }

        const planLandingUrl = getPlanLandingUrl(auth.plan?.plan_data) || null;
        const startIdx = current.reduce((max, c) => Math.max(max, c?.ad_index ?? -1), -1) + 1;
        const assignedIds = Array.isArray(provided_image_asset_ids) ? provided_image_asset_ids : [];

        const added = [];
        for (let i = 0; i < count; i++) {
          const blank = makeBlankCreative({
            ad_index: startIdx + i,
            ad_set_role: "cold",
            landing_url: planLandingUrl,
          });
          if (angle) blank.angle = { ...angle };
          const assetId = assignedIds[i];
          if (assetId) {
            blank.provided_image = { asset_id: assetId, ad_ready: visionByAssetId[assetId]?.ad_ready === true };
          }
          added.push(blank);
        }

        const nextCreatives = [...current, ...added];
        await writeDraft(supabase, userId, planId, nextCreatives, locked_state);

        // Bump confirmed_counts so reconciliation + the editor agree.
        const prior = phase.confirmed_counts || { ad_count: current.length, angle_count: 1 };
        const nextCounts = {
          ad_count: (prior.ad_count || current.length) + count,
          angle_count: (prior.angle_count || 1) + (new_angle ? 1 : 0),
        };
        await patchPhaseState(supabase, userId, planId, {
          confirmed_counts: nextCounts,
          status: PHASE_STATUSES.BUILDING,
        });

        // Keep the plan's canonical ad count in sync so the brief + budget math
        // reflect the larger set. Best-effort — never block on it.
        await bumpPlanAdCount(supabase, userId, planId, auth.plan?.plan_data, nextCounts.ad_count).catch((err) => {
          console.warn("[creativePhase:tool] add_ads plan_data ad-count bump failed", { plan_id: planId, error: err?.message });
        });

        console.log("[creativePhase:tool] add_ads appended boxes", {
          plan_id: planId, added: added.length, new_ad_count: nextCounts.ad_count,
        });
        return JSON.stringify({
          ok: true,
          added: added.length,
          ad_count: nextCounts.ad_count,
          angle_count: nextCounts.angle_count,
          new_ad_indices: added.map((c) => c.ad_index),
        });
      } catch (err) {
        console.error("[creativePhase:tool] add_ads failed", { plan_id: planId, error: err?.message });
        return JSON.stringify({ error: err?.message || "add_ads_failed" });
      }
    },
  });
}

/**
 * Update the plan's canonical ad-count field in place. Writes the v5 native
 * field when the plan is v5; falls back to the v4 capacity field. Leaves the
 * rest of plan_data untouched. No-op when neither field exists (the editor's
 * confirmed_counts is still the live source for the creative phase).
 */
async function bumpPlanAdCount(supabase, userId, planId, planData, newAdCount) {
  const data = planData || {};
  let nextData = null;
  if (data.test_structure && typeof data.test_structure === "object") {
    nextData = { ...data, test_structure: { ...data.test_structure, ad_count: newAdCount } };
  } else if (data.creative_capacity && typeof data.creative_capacity === "object") {
    nextData = { ...data, creative_capacity: { ...data.creative_capacity, total_creatives: newAdCount } };
  }
  if (!nextData) return;
  await supabase
    .from("campaign_plans")
    .update({ plan_data: nextData })
    .eq("id", planId)
    .eq("user_id", userId);
}
