/**
 * build_campaign — the unified "build it all" tool (BLOT-ADAPTIVE-CAMPAIGN-BUILD.md §3.3).
 *
 * The single yes. After Blot has gathered everything in one conversation — product,
 * budget, audience, the agreed angles, and which ads use the user's own creatives —
 * the user says "build it," and Blot calls this ONCE. It composes the three things
 * that already exist, in order:
 *   1. Emit the plan brief (runCampaignPlanEmit — the production plan pipeline).
 *   2. Seed the creative boxes from the agreed angles (seedCreativesFromAngles).
 *   3. Mark the cohort as pending generation, for runGeneration to own and build.
 *
 * The plan card renders immediately (brief done); the creatives fill in the tab as
 * each lands. Nothing here authors strategy — the angles and copy are the LLM's,
 * the budget/CPA math is the plan engine's. This tool is the courier that runs the
 * pipeline the user just approved.
 *
 * This is the ONLY way a campaign gets built. There is no separate plan-only tool
 * and no creative-phase conversation behind a "Build the ads" button.
 */

import { tool } from "ai";
import { z } from "zod";
import { runCampaignPlanEmit, campaignPlanInputSchema } from "./proposeCampaignPlan";
import { buildDestinationCheckNote } from "@/lib/ads/plan/checkPlanDestination";
import { distributeAdsAcrossAngles } from "./generateCreativeSet";
import { angleProposalSchema, assetMappingSchema } from "@/lib/ai/agents/blot/creativePhase/tools/proposeCreativePlan";
import { seedCreativesFromAngles, applyAssetMapping } from "@/lib/ai/agents/blot/creativePhase/generation/seedCohort";
import { loadDraft, writeDraft, patchPhaseState } from "@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers";
import {
  PHASE_STATUSES, HARD_GAP_IDS, closeHardGap, defaultHardGaps,
} from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";
import { resolveAssetMedia, resolveAssetIdAliases } from "@/services/assets/resolveAssetUrls";
import { collectReferenceImageUrls } from "@/lib/ai/shared/referenceImages";
import { getPlanLandingUrl, getPlanLeadDestination, getPlanLeadFormSpec } from "@/lib/ads/plan/planAccessors";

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
        .describe("Optional. Map specific ads to the images the user shared. Two pools, set by `source`: \"library\" images you name by their [asset <id>], and \"reference\" ads the user dragged in from the Research panel — those carry NO [asset <id>] on purpose, so pass source: \"reference\" with asset_id: null and the server resolves the image. Each entry sets HOW to use it via `use`: drop_in (their finished ad, run exactly), replicate (keep a reference ad's exact layout, swap in the product and words), like_this (recreate its look, restaging the scene), or seed (generate from it as the product base). Only for images the USER shared. If the user pointed at a reference ad and you leave it out of this array, their reference is ignored and that ad builds from scratch."),
    }),
    execute: async (args) => {
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });

      // ── 1. Emit the plan brief (identical pipeline to propose_plan_document) ──
      const { angles: inputAngles, rationale, buyer_reason_map, asset_mapping, ...planArgs } = args;

      // Normalize + backstop the asset mapping up front, so BOTH the ad-count
      // floor and the bind use the corrected set. LLM adherence on shared videos
      // is unreliable — it sometimes maps a video with the wrong id, sometimes
      // omits it — so make binding DETERMINISTIC here instead of trusting the model:
      //   (a) Ids: the LLM sometimes passes a #mention filename instead of the
      //       asset UUID (videos especially — they carry no [asset <id>] annotation
      //       to copy). Resolve those, else the box generates over the asset.
      //   (b) Missing videos: a video can't be generated, so a shared one must
      //       ALWAYS run as-is. Force-bind any the mapping missed as drop_in
      //       (no ad_index → applyAssetMapping's rescue lands it on an open box).
      const sharedVideoIds = (context.sharedImages || [])
        .filter((i) => i?.asset_id && (i.is_video || i.image_kind === "video"))
        .map((i) => i.asset_id);
      //   (c) Reference ads: an ad dragged in from the Research panel has NO
      //       `assets` row on purpose (it must never enter the user's library),
      //       so the model has no id to name and marks the entry
      //       source:"reference" instead. Resolve those to real urls here, from
      //       the conversation's flagged reference set — the SAME collector the
      //       chat replicate_ad path uses, so both agree on what a reference is.
      //       Entries are served in mapping order; with a single reference in
      //       play (the common case) every entry gets it.
      const referenceUrls = collectReferenceImageUrls({
        history: context.history,
        referenceImageUrls: context.referenceImageUrls,
      });
      let refCursor = 0;
      let unresolvedReferences = 0;
      const aliasMap = await resolveAssetIdAliases(supabase, userId, (asset_mapping || []).map((m) => m?.asset_id));
      const effectiveMapping = (asset_mapping || []).map((m) => {
        if (m?.source === "reference") {
          // Fall back to the first reference when the model mapped more entries
          // than the user shared — "copy that ad" for two ads is a real ask.
          const url = referenceUrls[refCursor] || referenceUrls[0] || null;
          refCursor += 1;
          if (!url) {
            unresolvedReferences += 1;
            return null;
          }
          return { ...m, asset_id: null, url };
        }
        return m?.asset_id && aliasMap[m.asset_id] ? { ...m, asset_id: aliasMap[m.asset_id] } : m;
      }).filter(Boolean);
      const mappedSet = new Set(effectiveMapping.map((m) => m?.asset_id).filter(Boolean));
      for (const vid of sharedVideoIds) {
        if (!mappedSet.has(vid)) {
          effectiveMapping.push({ asset_id: vid, use: "drop_in" });
          mappedSet.add(vid);
        }
      }

      // Ads the user PROVIDED a creative for are non-negotiable — count the
      // distinct assets (by asset_id, NOT the guessed ad_index) and pass it as the
      // plan's ad-count FLOOR so there's always a box for every asset the user
      // handed us (now including any force-bound video). applyAssetMapping's rescue
      // guarantees each lands on one.
      const providedCreativeCount = mappedSet.size;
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
        // fall through: the seeding block below runs on emitted.plan_id/plan_data.
      }

      // Any emit bail (budget_not_confirmed, missing_economics, etc.) surfaces to
      // the LLM verbatim — no boxes seeded, no build kicked.
      if (emitted.error || !emitted.plan_id) return emitStr;

      const planId = emitted.plan_id;
      const planData = emitted.plan_data || {};
      const plan = { id: planId, plan_data: planData };
      const product = planData.product || null;

      // ── 1b. Instant Form leads: flag the form as needing completion ──
      // The plan runs Meta's in-ad form. Meta MANDATES a privacy policy URL to
      // create the form, so we don't prefill one — the user finishes it in the
      // Creatives tab's form editor (Destination → Edit): add the privacy
      // policy, tweak the questions, see a live preview. Surface that as the one
      // remaining step before launch.
      const isLeadsPlan = planData.objective === "OUTCOME_LEADS" || planData.objective === "LEADS";
      // The form is "done" once its spec has a privacy policy URL (Meta's one hard
      // requirement). The form itself is created at push, not now — so we check the
      // saved spec, not a form id.
      const leadFormSpec = getPlanLeadFormSpec(planData);
      const needsLeadForm = isLeadsPlan
        && getPlanLeadDestination(planData) === "INSTANT_FORM"
        && !(leadFormSpec && leadFormSpec.privacyPolicyUrl);
      // What Blot saw on the destination page, as a line for the reply. Read off the plan the
      // emit just stamped, so both build paths below report it — including the one where the
      // creative build fails and the plan is all the owner gets back.
      const landingPageNote = buildDestinationCheckNote(planData);

      const leadFormNote = needsLeadForm
        ? "This runs as a Meta Instant Form — leads fill it out inside the ad (name + email), no landing page. One step is left before launch: open the Creatives tab, click Edit on the form under Destination, and add your privacy policy link (Meta requires one). Mention that to the user."
        : null;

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

        // A video must NEVER ride the angle seed path: seedCreativesFromAngles
        // tags an angle-assigned asset ad_ready:false, which resolveBoxMode reads
        // as "seed" → the builder tries to feed a video into an IMAGE model (a
        // stuck box). Videos are force-bound as drop_in via effectiveMapping, the
        // single video binder — so strip them from every angle to avoid a second,
        // broken binding.
        const videoIdSet = new Set(sharedVideoIds);
        const anglesForSeed = angles.map((a) => ({
          ...a,
          provided_image_asset_ids: Array.isArray(a.provided_image_asset_ids)
            ? a.provided_image_asset_ids.filter((id) => !videoIdSet.has(id))
            : a.provided_image_asset_ids,
        }));

        // Bind the user's shared assets onto their boxes (drop-in / like-this /
        // seed) so BUILDING uses the real asset instead of generating over it.
        // applyAssetMapping honors the LLM's ad_index hint, else rescues the asset
        // onto an open box — it never silently drops a user creative. The mapping
        // was already normalized + video-backstopped up top (effectiveMapping).
        const mappedIds = effectiveMapping.map((m) => m?.asset_id).filter(Boolean);
        const mappedMedia = mappedIds.length
          ? await resolveAssetMedia(supabase, userId, mappedIds)
          : {};
        const videoAssetIds = Object.entries(mappedMedia)
          .filter(([, m]) => m?.isVideo)
          .map(([id]) => id);

        const { boxes: seeded, placed, unplaceable } = applyAssetMapping(
          seedCreativesFromAngles({ angles: anglesForSeed, planLandingUrl }),
          effectiveMapping,
          videoAssetIds,
        );
        // `unplaceable` means more shared images than ad boxes — should not
        // happen now that ad_count is floored by the distinct-asset count, but
        // if it ever does, surface it to the user instead of losing their image.
        // Videos are no longer rejected here — they bind as drop-in video ads.
        let assetNote = null;
        if (Array.isArray(asset_mapping) && asset_mapping.length) {
          if (unplaceable.length > 0) {
            assetNote = `${unplaceable.length} of the images you shared couldn't be placed — the plan has fewer ads than images you gave me. I built with the rest; tell me if you want more ads so they all run.`;
          }
        }
        // A reference entry that resolved to nothing means the ad generated from
        // scratch instead of from the ad the user pointed at — the exact silent
        // failure this whole path exists to prevent. Say it out loud so Blot can
        // tell the user rather than presenting a different ad as what they asked for.
        const referenceNote = unresolvedReferences > 0
          ? `${unresolvedReferences} ad(s) were meant to copy a reference ad, but I couldn't find the reference in this conversation — those ads were generated from the product instead. Tell the user plainly and ask them to drag the ad in from Research again.`
          : null;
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
          // Clear any Stop from a previous run. Without this a build that was
          // canceled once leaves the flag set and every future build for this
          // plan cancels itself on its first box. Same for a stale lease or a
          // previous build's failed-attempt count.
          canceled_at: null,
          generation_lease: null,
          barren_attempts: 0,
          generation_progress: {
            total: seeded.length,
            completed: 0,
            current_angle: null,
            started_at: new Date().toISOString(),
          },
        });

        // ── 3. The build is now OWNED, not fired and forgotten ──
        //
        // This used to run the whole fan-out here, in a detached
        // `Promise.resolve().then(...)` that nothing awaited and nothing kept
        // alive. It died with the chat response every time the browser
        // disconnected or the turn was cut short, stranding the draft on
        // `generating` with editing locked and no way back. Seeding the boxes and
        // flipping the status IS the durable handoff: the work to do is now a
        // fact in the database, and runGeneration picks it up inside a request
        // that stays open (kicked by the client, swept by cron if nobody looks).
        // See generationLease.js for why an owner is the fix and not a longer
        // timeout.

        return JSON.stringify({
          plan_id: planId,
          plan_data: planData,
          campaign_entity_id: emitted.campaign_entity_id,
          campaign_name: emitted.campaign_name,
          build_started: true,
          ad_count: planAdCount,
          angle_count: angles.length,
          ...(assetNote && { asset_note: assetNote }),
          ...(referenceNote && { reference_note: referenceNote }),
          ...(leadFormNote && { lead_form_note: leadFormNote }),
          ...(landingPageNote && { landing_page_note: landingPageNote }),
        });
      } catch {
        // The plan emitted fine; only the creative seeding/kick failed. Return the
        // plan so the card still renders — the user can build creatives from the
        // creative phase as a fallback.
        return JSON.stringify({
          plan_id: planId,
          plan_data: planData,
          campaign_entity_id: emitted.campaign_entity_id,
          campaign_name: emitted.campaign_name,
          build_started: false,
          note: "Plan built; creative build didn't start — open the plan to build the ads.",
          ...(leadFormNote && { lead_form_note: leadFormNote }),
          ...(landingPageNote && { landing_page_note: landingPageNote }),
        });
      }
    },
  });
}
