/**
 * build_campaign builds the agreed strategy and its approved creatives in one call.
 *
 * It takes no arguments. Every decision it builds is read off the conversation, where
 * the owner agreed it: the strategy (objective, budget, geo, the ads and their copy) and
 * the approved picture for each ad that needs one. In order:
 *   1. Refuse, before anything is written, unless the strategy is agreed and every ad
 *      that needs a picture has one approved. A refusal after the emit would leave a plan
 *      row with no creatives behind it.
 *   2. Emit the plan through the production plan pipeline (runCampaignPlanEmit).
 *   3. Seed one box per ad in strategy order and mark the cohort generating, which hands
 *      the build to runGeneration.
 */

import { tool } from "ai";
import { z } from "zod";
import { runCampaignPlanEmit } from "./proposeCampaignPlan";
import { refuseBuild, seedStrategyBoxes } from "./strategyBuild";
import { buildDestinationCheckNote } from "@/lib/ads/plan/checkPlanDestination";
import { needsPageLink, planObjective } from "@/lib/ads/plan/pageLinkRule";
import { readApprovedScenes } from "@/lib/ads/creative/approvedScenes";
import { adLabelList } from "@/lib/ads/creative/adNumbering";
import { loadDraft, writeDraft, patchPhaseState } from "@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers";
import {
  PHASE_STATUSES, HARD_GAP_IDS, closeHardGap, defaultHardGaps,
} from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";
import { collectReferenceImageUrls } from "@/lib/ai/shared/referenceImages";
import { getPlanLandingUrl, getPlanLeadDestination, getPlanLeadFormSpec } from "@/lib/ads/plan/planAccessors";
import { readStrategyRecord, currentStrategy, markStrategyBuilt } from "@/lib/ads/campaignFlow/strategy/strategyRecord";
import { readResearch } from "@/lib/ads/campaignFlow/research/researchRecord";
import { toBuildInput } from "@/lib/ads/campaignFlow/strategy/toBuildInput";

/**
 * Meta requires a privacy policy link to create an Instant Form, so a leads plan on the
 * in-ad form has one step left before launch until its saved spec carries one.
 */
function leadFormNoteFor(planData) {
  const isLeads = planData.objective === "OUTCOME_LEADS" || planData.objective === "LEADS";
  const needsForm = isLeads
    && getPlanLeadDestination(planData) === "INSTANT_FORM"
    && !getPlanLeadFormSpec(planData)?.privacyPolicyUrl;
  return needsForm
    ? "This runs as a Meta Instant Form, so leads fill it in inside the ad with no landing page. One step is left before launch: in the Creatives tab, click Edit on the form under Destination and add a privacy policy link, which Meta requires. Tell the owner."
    : null;
}

/** Meta sends this campaign to a page and the product has none, so it can't launch until a link is added. */
function pageLinkNoteFor(planData) {
  const needsLink = needsPageLink(planObjective(planData), getPlanLeadDestination(planData)) && !getPlanLandingUrl(planData);
  return needsLink
    ? "This campaign sends people to a page, and the product has no link, so Meta won't launch it until one is added. Each ad is marked unfinished at its Destination until it has one: they add the page to the product, or a link on each ad. Tell the owner."
    : null;
}

/** Counts, angles and pictures were all agreed before the build could run. */
const agreedGaps = () => [HARD_GAP_IDS.COUNTS_CONFIRMED, HARD_GAP_IDS.ANGLES_CONFIRMED, HARD_GAP_IDS.SCENES_CONFIRMED]
  .reduce((gaps, id) => closeHardGap(gaps, id), defaultHardGaps());

export function createBuildCampaignTool(context) {
  const { supabase, userId } = context;

  return tool({
    description:
      "Build the agreed strategy and its approved creatives in one go: the plan, then every ad. "
      + "Takes no arguments. Call it once, after every creative is agreed.",
    inputSchema: z.object({}),
    execute: async () => {
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });

      const productId = context.mentionScope?.activeProductId || null;
      const record = readStrategyRecord(context.conversation, { productId });
      const refusal = refuseBuild(record, readApprovedScenes(context.conversation));
      if (refusal) return JSON.stringify(refusal);

      const strategy = currentStrategy(record).strategy;
      const research = readResearch(context.conversation, { productId });
      const { planArgs, angles, assetMapping } = toBuildInput({ strategy, research, productId });

      const emitStr = await runCampaignPlanEmit({ args: planArgs, context });
      let emitted;
      try {
        emitted = JSON.parse(emitStr);
      } catch {
        return emitStr;
      }
      // A plan already exists for this conversation. One with creatives is returned as it
      // is, so a retry never re-seeds a live cohort. One without creatives is a build that
      // stopped after the emit, so seeding resumes on that same plan row.
      if (emitted.already_existed && emitted.plan_id) {
        const existingCohort = await loadDraft(supabase, userId, emitted.plan_id).catch(() => null);
        if ((existingCohort?.creatives?.length || 0) > 0) {
          return JSON.stringify({
            plan_id: emitted.plan_id,
            plan_data: emitted.plan_data,
            campaign_entity_id: emitted.campaign_entity_id,
            campaign_name: emitted.campaign_name,
            build_started: false,
            already_existed: true,
          });
        }
      }
      // A pipeline bounce (budget, geo, economics) goes back to Blot verbatim.
      if (emitted.error || !emitted.plan_id) return emitStr;

      const planId = emitted.plan_id;
      const planData = emitted.plan_data || {};
      const planResult = {
        plan_id: planId,
        plan_data: planData,
        campaign_entity_id: emitted.campaign_entity_id,
        campaign_name: emitted.campaign_name,
      };
      const leadFormNote = leadFormNoteFor(planData);
      // A landing page research read is already in the strategy's findings, and saying it
      // again at the build repeats it. Only a check research never had is news.
      const landingPageNote = research?.sections?.page?.read ? null : buildDestinationCheckNote(planData);
      const pageLinkNote = pageLinkNoteFor(planData);
      const notes = {
        ...(leadFormNote && { lead_form_note: leadFormNote }),
        ...(pageLinkNote && { page_link_note: pageLinkNote }),
        ...(landingPageNote && { landing_page_note: landingPageNote }),
      };

      try {
        const { boxes, mapping, missing } = seedStrategyBoxes({
          record,
          angles,
          assetMapping,
          scenes: readApprovedScenes(context.conversation),
          referenceUrls: collectReferenceImageUrls({
            history: context.history,
            referenceImageUrls: context.referenceImageUrls,
          }),
          planLandingUrl: getPlanLandingUrl(planData) || null,
        });
        // The gate above checked these same ads before the emit. If an approval went away
        // since, nothing renders unapproved: the plan row stays without a cohort, and the
        // next build resumes on it once the picture is agreed again.
        if (missing.length > 0) {
          return JSON.stringify({
            error: "scenes_not_approved",
            plan_id: planId,
            unapproved_ad_indexes: missing,
            say_to_user:
              `Nothing was generated. ${adLabelList(missing)} ${missing.length === 1 ? "has" : "have"} no approved picture. `
              + "Get the owner's go on it, then call build_campaign again.",
          });
        }
        await writeDraft(supabase, userId, planId, boxes, {});

        const adCount = strategy.ads.length;
        const angleCount = new Set(strategy.ads.map((ad) => ad.angle.trim().toLowerCase())).size;
        await patchPhaseState(supabase, userId, planId, {
          proposed_plan: { ad_count: adCount, angles, asset_mapping: mapping, rationale: null, gaps: [], budget_math_note: null },
          confirmed_counts: { ad_count: adCount, angle_count: angleCount },
          hard_gaps: agreedGaps(),
          status: PHASE_STATUSES.GENERATING,
          // A fresh build clears what a previous run left behind: a Stop that would cancel
          // this build on its first box, a stale lease, a failed-attempt count.
          canceled_at: null,
          generation_lease: null,
          barren_attempts: 0,
          generation_progress: {
            total: boxes.length,
            completed: 0,
            current_angle: null,
            started_at: new Date().toISOString(),
          },
        });
        await markStrategyBuilt({
          supabase, userId, conversationId: context.conversationId, conversation: context.conversation, planId,
        }).catch(() => null);

        // The plan pipeline sizes its own ad count from the budget. The boxes follow the
        // agreed strategy, so a brief that counts differently is said out loud.
        const planAdCount = getAdAndAngleCounts(planData).adCount;
        return JSON.stringify({
          ...planResult,
          build_started: true,
          ad_count: adCount,
          angle_count: angleCount,
          say_to_user:
            "The images are generating now and take a few minutes. Nothing is on Meta and nothing is spending: "
            + "when they finish, the owner checks the ads in the campaign panel, clicks Review, then Launch as Drafts in Meta, "
            + "which creates everything paused.",
          ...(planAdCount > 0 && planAdCount !== adCount && {
            ad_count_note:
              `The plan brief counts ${planAdCount} ads, and the agreed strategy has ${adCount}. `
              + `All ${adCount} agreed ads are building. Tell the owner in one line so the brief's number doesn't surprise them.`,
          }),
          ...notes,
        });
      } catch {
        // The plan emitted; only seeding failed. The plan card still renders.
        return JSON.stringify({
          ...planResult,
          build_started: false,
          note: "The plan is built, but the ads didn't start building. Open the plan to build them.",
          ...notes,
        });
      }
    },
  });
}
