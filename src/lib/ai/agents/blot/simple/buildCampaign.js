/**
 * build_campaign — the unified "build it all" tool (BLOT-ADAPTIVE-CAMPAIGN-BUILD.md §3.3).
 *
 * The single yes. After Blot has gathered everything in one conversation — product,
 * budget, audience, the agreed angles, and which ads use the user's own creatives —
 * the user says "build it," and Blot calls this ONCE. It composes the three things
 * that already exist, in order:
 *   1. Emit the plan brief (runCampaignPlanEmit — the exact propose_plan_document pipeline).
 *   2. Seed the creative boxes from the agreed angles (seedCreativesFromAngles).
 *   3. Kick the fan-out orchestrator to build every creative (buildCohortCreatives).
 *
 * The plan card renders immediately (brief done); the creatives fill in the tab as
 * each lands. Nothing here authors strategy — the angles and copy are the LLM's,
 * the budget/CPA math is the plan engine's. This tool is the courier that runs the
 * pipeline the user just approved.
 *
 * Gated: only registered when UNIFIED_CREATIVE_BUILD_ENABLED is on. The two-step
 * propose_plan_document → creative-phase flow stays the fallback.
 */

import { tool } from "ai";
import { z } from "zod";
import { runCampaignPlanEmit, campaignPlanInputSchema } from "./proposeCampaignPlan";
import { distributeAdsAcrossAngles } from "./generateCreativeSet";
import { angleProposalSchema, assetMappingSchema } from "@/lib/ai/agents/blot/creativePhase/tools/proposeCreativePlan";
import { seedCreativesFromAngles, applyAssetMapping } from "@/lib/ai/agents/blot/creativePhase/generation/seedCohort";
import { buildCohortCreatives } from "@/lib/ai/agents/blot/creativePhase/generation/buildCohortCreatives";
import { insertCompletionMessage } from "@/lib/ai/agents/blot/creativePhase/tools/generateRemainingCreatives";
import { loadDraft, writeDraft, patchPhaseState } from "@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers";
import {
  PHASE_STATUSES, HARD_GAP_IDS, closeHardGap, defaultHardGaps,
} from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";
import { getPlanLandingUrl, getPlanLeadDestination, getPlanLeadFormId } from "@/lib/ads/plan/planAccessors";
import { createAndPinLeadForm, derivePrivacyUrlPlaceholder } from "@/lib/ads/leadForm/createAndPinLeadForm";

export function createBuildCampaignTool(context) {
  const { supabase, userId } = context;

  return tool({
    description:
      "Build the ENTIRE campaign — plan brief AND every creative — in one go. Call this ONCE, only after the user has explicitly said yes to the plan you summarized (product, budget, audience, the angles, and which ads use their own images). It emits the plan brief, seeds the ad boxes from your angles, and generates every creative automatically — the plan card appears and the ads fill in as they build. Same budget honesty rule as propose_plan_document: never call with budget_origin 'blot_inferred'. Pass the campaign shape plus the angles you and the user aligned on (each grounded in a real anchor, each owning a DISTINCT buyer reason). Keep your reply this turn brief — the plan and creatives are building.",
    inputSchema: campaignPlanInputSchema.extend({
      angles: z.array(angleProposalSchema).min(1).max(8)
        .describe("The creative angles to test, agreed with the user. Each = a distinct buyer reason + grounded anchor. You don't need the per-angle ad split — the plan's ad count is distributed across them automatically."),
      rationale: z.string().min(20)
        .describe("Why this angle set — what anchors, learnings, and constraints drove it."),
      buyer_reason_map: z.string().min(40)
        .describe("The audience's real purchase drivers + top objections, then one line mapping each angle to the DISTINCT driver/objection it owns. Proves no two angles share a reason."),
      asset_mapping: z.array(assetMappingSchema).optional()
        .describe("Optional. Map specific ads to the user's shared images (by [asset <id>] from the attachment note). Each entry sets HOW to use it via `use`: drop_in (their finished ad, used exactly), like_this (recreate its look around the product), or seed (generate from it as the product base). Only for images the USER shared."),
    }),
    execute: async (args) => {
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });

      // ── 1. Emit the plan brief (identical pipeline to propose_plan_document) ──
      const { angles: inputAngles, rationale, buyer_reason_map, asset_mapping, ...planArgs } = args;
      // Ads the user PROVIDED a creative for are non-negotiable — count the
      // distinct IMAGES (by asset_id, NOT the guessed ad_index) and pass it as
      // the plan's ad-count FLOOR so there is always a box for every image the
      // user handed us. Flooring by ad_index used to under-provision when the
      // LLM's indices collided (e.g. all 0 → floor 1), which then dropped images
      // for lack of boxes. Distinct-asset flooring guarantees the boxes exist;
      // applyAssetMapping's rescue guarantees each image lands on one.
      const providedCreativeCount = new Set(
        (Array.isArray(asset_mapping) ? asset_mapping : [])
          .filter((m) => m?.asset_id)
          .map((m) => m.asset_id),
      ).size;
      // A test of N distinct angles needs at least N ads — you can't test more
      // angles than ads, and distributeAdsAcrossAngles would otherwise silently
      // drop the angles that land on 0 (the "Blot proposed 2, plan built 1" bug).
      // Blot's angle set IS its decision, so floor its ad_count at the angle count
      // (it can still choose MORE for variants). The budget's clean-read ceiling is
      // a reference Blot already reasoned over — never a cap that erases an angle.
      const decidedAdCount = Math.max(Number(planArgs.ad_count) || 0, inputAngles.length);
      const emitStr = await runCampaignPlanEmit({
        args: { ...planArgs, ad_count: decidedAdCount, provided_creative_count: providedCreativeCount },
        context,
      });
      let emitted;
      try {
        emitted = JSON.parse(emitStr);
      } catch {
        return emitStr;
      }
      // A draft already existed for this conversation (a duplicate/retry build).
      // Two cases, told apart by whether the earlier build actually produced a
      // creative cohort:
      //   1. It fully built (cohort has creatives) — surface it unchanged. Do NOT
      //      re-seed, which would clobber the live cohort.
      //   2. It's a half-built ORPHAN — the first call persisted the plan row but
      //      died before seeding (no cohort). This is the real dogfood failure:
      //      the model called build_campaign twice, the first attempt threw after
      //      the plan insert, the retry hit the draft-exists guard, and the user
      //      got a plan with an empty creative tab. RESUME instead: fall through to
      //      seed + build on the SAME plan row so the ads actually fill in.
      if (emitted.already_existed && emitted.plan_id) {
        const existingCohort = await loadDraft(supabase, userId, emitted.plan_id).catch(() => null);
        const alreadyBuilt = (existingCohort?.creatives?.length || 0) > 0;
        if (alreadyBuilt) {
          return JSON.stringify({
            plan_id: emitted.plan_id,
            plan_data: emitted.plan_data,
            campaign_entity_id: emitted.campaign_entity_id,
            campaign_name: emitted.campaign_name,
            build_started: false,
            already_existed: true,
          });
        }
        console.warn("[build_campaign] resuming orphan draft — plan row existed with no cohort, re-seeding", {
          plan_id: emitted.plan_id,
        });
        // fall through: the seeding block below runs on emitted.plan_id/plan_data.
      }

      // Any emit bail (budget_not_confirmed, missing_economics, etc.) surfaces to
      // the LLM verbatim — no boxes seeded, no build kicked.
      if (emitted.error || !emitted.plan_id) return emitStr;

      const planId = emitted.plan_id;
      const planData = emitted.plan_data || {};
      const plan = { id: planId, plan_data: planData };
      const product = planData.product || null;

      // ── 1b. Instant Form leads: create the form NOW, in the build ──
      // "Just build it" — a leads plan on the Instant Form path needs a form
      // before it can launch, so auto-create a simple name + email one instead
      // of a separate hand-off turn. Best-effort: any miss (no Page, no site to
      // source a privacy URL, Meta rejects) becomes a note Blot surfaces so the
      // user can finish it with create_lead_form — it never blocks the build.
      const isLeadsPlan = planData.objective === "OUTCOME_LEADS" || planData.objective === "LEADS";
      let leadFormNote = null;
      if (isLeadsPlan && getPlanLeadDestination(planData) === "INSTANT_FORM" && !getPlanLeadFormId(planData)) {
        const privacyUrl = derivePrivacyUrlPlaceholder(getPlanLandingUrl(planData));
        if (!privacyUrl) {
          leadFormNote = "This is an Instant Form campaign, so it needs a lead form before it can launch. Meta requires a privacy policy URL — give me yours and I'll create a name + email form.";
        } else {
          const { form, error } = await createAndPinLeadForm({
            supabase, userId, metaAccessToken: context.metaAccessToken, planId,
            spec: {
              name: `${emitted.campaign_name || product?.name || "Leads"} — Instant Form`,
              privacyPolicyUrl: privacyUrl,
              standardFields: ["full_name", "email"],
            },
          });
          if (error) {
            leadFormNote = `I couldn't auto-create the Instant Form (${error}) Give me your privacy policy URL — or the missing piece — and I'll set it up.`;
          } else {
            planData.lead_form_id = form.id;
            planData.lead_form_name = form.name;
            leadFormNote = `I set up a simple name + email Instant Form and attached it. Privacy link is set to ${privacyUrl} as a placeholder — tell me your real privacy policy URL if that's not it, or if you want to add questions.`;
          }
        }
      }

      // ── 2. Seed the boxes from the agreed angles (deterministic ad-count split) ──
      try {
        const { adCount } = getAdAndAngleCounts(planData);
        const llmSum = inputAngles.reduce((s, a) => s + (Number(a.ad_count_in_angle) || 0), 0);
        const planAdCount = adCount > 0 ? adCount : (llmSum > 0 ? llmSum : inputAngles.length);
        // Distribute the plan's ad count across the proposed angles. If the LLM
        // proposed MORE angles than the budget funds (it shouldn't — the prompt
        // sizes angles to capacity — but guard anyway), the extras get 0 ads and
        // wouldn't be built. Drop them so the seeded cohort, the confirmed counts,
        // and the returned angle_count all agree on what actually gets built.
        const angles = distributeAdsAcrossAngles(inputAngles, planAdCount)
          .filter((a) => (Number(a.ad_count_in_angle) || 0) > 0);
        const planLandingUrl = getPlanLandingUrl(planData) || null;

        // Bind the user's shared images onto their boxes (drop-in / like-this /
        // seed) so BUILDING uses the real image instead of generating over it.
        // applyAssetMapping honors the LLM's ad_index hint, else rescues the
        // image onto an open box — it never silently drops a user creative.
        const { boxes: seeded, placed, unplaceable } = applyAssetMapping(
          seedCreativesFromAngles({ angles, planLandingUrl }),
          asset_mapping,
        );
        // `unplaceable` means more shared images than ad boxes — should not
        // happen now that ad_count is floored by the distinct-asset count, but
        // if it ever does, surface it to the user instead of losing their image.
        let assetNote = null;
        if (Array.isArray(asset_mapping) && asset_mapping.length) {
          console.info("[build_campaign] asset_mapping applied", {
            plan_id: planId,
            requested: asset_mapping.length,
            placed: placed.length,
            unplaceable: unplaceable.length,
          });
          if (unplaceable.length > 0) {
            assetNote = `${unplaceable.length} of the images you shared couldn't be placed — the plan has fewer ads than images you gave me. I built with the rest; tell me if you want more ads so they all run.`;
          }
        }
        // Fresh cohort for a fresh plan — start with an empty locked_state.
        await writeDraft(supabase, userId, planId, seeded, {});

        // Both hard gaps close at once: the unified flow confirmed counts AND
        // angles in the same yes. Go straight to generating.
        const hardGaps = closeHardGap(
          closeHardGap(defaultHardGaps(), HARD_GAP_IDS.COUNTS_CONFIRMED),
          HARD_GAP_IDS.ANGLES_CONFIRMED,
        );
        await patchPhaseState(supabase, userId, planId, {
          proposed_plan: {
            ad_count: planAdCount,
            angles,
            asset_mapping: asset_mapping || [],
            rationale,
            gaps: [],
            budget_math_note: null,
          },
          confirmed_counts: { ad_count: planAdCount, angle_count: angles.length },
          hard_gaps: hardGaps,
          status: PHASE_STATUSES.GENERATING,
          generation_progress: {
            total: seeded.length,
            completed: 0,
            current_angle: null,
            started_at: new Date().toISOString(),
          },
        });

        // ── 3. Kick the fan-out build in the background; announce on completion ──
        Promise.resolve().then(async () => {
          let filled = 0;
          let requested = seeded.length;
          try {
            const res = await buildCohortCreatives({ ctx: context, supabase, userId, planId, plan, product });
            filled = res?.filled || 0;
            if (Number.isInteger(res?.requested)) requested = res.requested;
          } catch (err) {
            console.error("[build_campaign] build failed", { plan_id: planId, error: err?.message });
          }
          await patchPhaseState(supabase, userId, planId, { status: PHASE_STATUSES.READY_FOR_EDIT });
          await insertCompletionMessage({ supabase, planId, filled, requested });
          console.log("[build_campaign] done", { plan_id: planId, filled });
        }).catch((err) => console.error("[build_campaign] background unhandled", { plan_id: planId, err: err?.message }));

        console.info("[build_campaign] EMITTED + BUILDING", {
          plan_id: planId, ad_count: planAdCount, angle_count: angles.length,
        });

        return JSON.stringify({
          plan_id: planId,
          plan_data: planData,
          campaign_entity_id: emitted.campaign_entity_id,
          campaign_name: emitted.campaign_name,
          build_started: true,
          ad_count: planAdCount,
          angle_count: angles.length,
          ...(assetNote && { asset_note: assetNote }),
          ...(leadFormNote && { lead_form_note: leadFormNote }),
        });
      } catch (err) {
        // The plan emitted fine; only the creative seeding/kick failed. Return the
        // plan so the card still renders — the user can build creatives from the
        // creative phase as a fallback.
        console.error("[build_campaign] seed/kick failed after emit", { plan_id: planId, error: err?.message });
        return JSON.stringify({
          plan_id: planId,
          plan_data: planData,
          campaign_entity_id: emitted.campaign_entity_id,
          campaign_name: emitted.campaign_name,
          build_started: false,
          note: "Plan built; creative build didn't start — open the plan to build the ads.",
          ...(leadFormNote && { lead_form_note: leadFormNote }),
        });
      }
    },
  });
}
