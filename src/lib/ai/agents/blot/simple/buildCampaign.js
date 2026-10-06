/**
 * build_campaign builds the recorded strategy and its creatives in one call.
 *
 * It takes no arguments. Every decision it builds is read off the conversation, where
 * propose_strategy recorded it: objective, budget, geo, the ads and their copy. In order:
 *   1. Refuse, before anything is written, unless a strategy is on record. A refusal
 *      after the emit would leave a plan row with no creatives behind it.
 *   2. Emit the plan through the production plan pipeline (runCampaignPlanEmit).
 *   3. Seed one box per ad in strategy order and mark the cohort generating, which hands
 *      the build to runGeneration. Each box's picture is art-directed as it renders.
 */

import { tool } from "ai";
import { z } from "zod";
import { runCampaignPlanEmit } from "./proposeCampaignPlan";
import { refuseBuild, seedStrategyBoxes } from "./strategyBuild";
import { buildDestinationCheckNote } from "@/lib/ads/plan/checkPlanDestination";
import { needsPageLink, planObjective } from "@/lib/ads/plan/pageLinkRule";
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
import { choiceFromStrategy } from "@/lib/ads/campaignFlow/strategy/strategyChoice";
import { buildCommitment, withCommitment, currentSettings, readCommitment } from "@/lib/ads/plan/planCommitment";
import { NO_PRICE } from "@/lib/ads/campaignFlow/strategy/recordStrategy";
import { seedLivingState, readLivingState } from "@/lib/ads/plan/livingState";
import { resultBasisFor } from "@/lib/ads/business/valuePerResult";
import { buildSpecialAdCategoriesUpdate } from "@/lib/ads/plan/planEditTransforms";
import { normalizeSpecialAdCategories } from "@/lib/ads/business/specialAdCategories";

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

/**
 * The strategy asked for a retention ad set and the builder could not make one. Its reason
 * is Meta's arithmetic, not a second opinion, but the owner read a plan with two ad sets.
 */
export function structureNoteFor({ strategy, planData }) {
  if (!strategy.structure?.retention_ad_set) return null;
  const built = (planData.campaigns || []).reduce((n, c) => n + (c.ad_sets?.length || 0), 0);
  if (built >= 2) return null;
  const why = planData.ad_set_decision?.explanation;
  return `The strategy added a retention ad set for past customers, and the build ran prospecting only.${why ? ` ${why}` : ""} Tell the owner, in plain words, before the build summary.`;
}

/** Meta sends this campaign to a page and the product has none, so it can't launch until a link is added. */
function pageLinkNoteFor(planData) {
  const needsLink = needsPageLink(planObjective(planData), getPlanLeadDestination(planData)) && !getPlanLandingUrl(planData);
  return needsLink
    ? "This campaign sends people to a page, and the product has no link, so Meta won't launch it until one is added. Each ad is marked unfinished until a link is entered in its Destination. Tell the owner."
    : null;
}

/**
 * Counts, angles and pictures are all settled by the recorded strategy, so the creative
 * phase's own gates open closed. They exist for a cohort the owner is assembling by hand;
 * a strategy build has already decided every one of them.
 */
const settledGaps = () => [HARD_GAP_IDS.COUNTS_CONFIRMED, HARD_GAP_IDS.ANGLES_CONFIRMED, HARD_GAP_IDS.SCENES_CONFIRMED]
  .reduce((gaps, id) => closeHardGap(gaps, id), defaultHardGaps());


/**
 * Whether this campaign can pay for itself, said at the moment the owner is deciding to spend.
 *
 * ⚠️ OWNER'S RULE: THIS IS SAID AT PLAN TIME, NOT SAVED FOR THE FIRST ANALYSIS. The handoff is the
 * last thing said before anyone launches, and a campaign that cannot clear break-even is not a
 * footnote on a report three weeks later.
 *
 * ⚠️ FACTS, NOT A SCRIPT (owner's call, 2026-09-28). Price and order value are one way to close a
 * gap; angle tests that bring the cost down and better audiences are others, and which fits is a
 * judgment about this account. So this hands Blot the numbers and says what they mean, and the
 * advice is Blot's. It never blocks: the campaign is worth running to find the real cost.
 *
 * Returns null when the expected cost clears break-even, or nothing prices a result.
 */
export function viabilityNoteFor({ strategy, planData }) {
  const c = readCommitment(planData);
  if (!c) return planData?.unpriced ? NO_PRICE : null;
  const money = (cents) => `$${(cents / 100).toFixed(2)}`;
  const breakEven = c.side_check?.break_even_per_result_cents ?? c.break_even_per_result_cents ?? null;
  const expected = c.expected_cost_per_result_cents;

  // Leads with no close rate: profit is not known, and Blot did not guess one.
  if (!breakEven) {
    if (resultBasisFor(strategy?.objective) !== "lead") return null;
    return `Profit per lead is unknown: nobody has said what share of leads become paying customers, and you did not guess. `
      + `Ask for it, and say the campaign is worth running to find the real cost per lead either way.`;
  }
  if (!expected || expected <= breakEven) return null;

  const gap = expected / breakEven;
  return [
    `At the expected ${money(expected)} per result the campaign does not pay for itself: break-even is ${money(breakEven)}.`,
    c.goal_realistic ? `The best the market has shown is ${money(c.goal_realistic.cost_per_result_cents)}, still above break-even.` : null,
    `To break even at the expected cost, what a customer is worth would have to rise about ${gap.toFixed(1)}x (price, or order value through bundles or upsells), or the cost per result fall to ${money(breakEven)}.`,
    `Say this plainly in the handoff, before they launch, and offer the strategies you judge fit for this account from what you see. It does not block the build.`,
  ].filter(Boolean).join(" ");
}

/**
 * What the model reads of build_campaign's result: everything but plan_data.
 *
 * ⚠️ THE PLAN IS FOR THE PANEL, NOT FOR THE HANDOFF. plan_data averaged 46k characters across
 * 58 builds (~12-15k tokens), read by Opus right before it writes the handoff, which works from
 * the strategy it just wrote, propose_strategy's numbers and the notes here, and is told not to
 * restate the plan. The stream still lifts plan_data from the raw result (planDocument).
 */
export function buildResultForModel(output) {
  try {
    const { plan_data: _planData, ...rest } = JSON.parse(output);
    return JSON.stringify(rest);
  } catch {
    return String(output ?? "");
  }
}

export function createBuildCampaignTool(context) {
  const { supabase, userId } = context;

  return tool({
    description:
      "Build the recorded strategy in one go: the plan, then every ad. Takes no arguments. "
      + "Call it once, straight after propose_strategy has recorded.",
    inputSchema: z.object({}),
    toModelOutput: ({ output }) => ({ type: "text", value: buildResultForModel(output) }),
    execute: async () => {
      if (!supabase || !userId) return JSON.stringify({ error: "Authentication required" });

      const productId = context.mentionScope?.activeProductId || null;
      const record = readStrategyRecord(context.conversation, { productId });
      const refusal = refuseBuild(record);
      if (refusal) return JSON.stringify(refusal);

      const strategy = currentStrategy(record).strategy;
      const research = readResearch(context.conversation, { productId });
      const { planArgs, angles: planAngles, assetMapping } = toBuildInput({ strategy, research, productId });
      // What the owner said a picture should show, at the images step. A v2 ad carries it in its design;
      // an idea of their own is written around it before it is drawn (writeOpenBoxes).
      const angles = planAngles.map((angle, i) => (strategy.ads[i]?.picture_direction ? { ...angle, picture_direction: strategy.ads[i].picture_direction } : angle));

      // The strategy is the one decision. The pipeline builds it rather than choosing again.
      const emitStr = await runCampaignPlanEmit({ args: planArgs, context, decidedChoice: choiceFromStrategy(strategy) });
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
      if (emitted.error || !emitted.plan_id) {
        /**
         * ⚠️ AND IT LEAVES A TRACE, BECAUSE IT DID NOT. Live 2026-09-22 a service account
         * approved its ads, build_campaign ran twice, no plan row was written, and the
         * whole event left NOTHING in the log — the emit's dozen bail points all return a
         * bare `{ error }` string to the model and none of them say so anywhere else. The
         * owner was told the draft "didn't finish assembling, say build it again", which
         * for a deterministic bail is a loop with no way out and no way in for anyone
         * trying to fix it. One line, at the one place the build path reads the result.
         */
        console.error("[build_campaign] plan emit bailed", {
          plan_error: emitted.error || "no plan_id returned",
          code: emitted.code || null,
          user_id: userId,
          product_id: productId,
        });
        return emitStr;
      }

      const planId = emitted.plan_id;
      /**
       * Write what Blot committed to onto the plan, before anything reads it.
       *
       * ⚠️ IT IS WRITTEN HERE RATHER THAN CARRIED THROUGH THE PIPELINE, DELIBERATELY. The plan
       * args travel through `runCampaignPlanEmit` → the strategist's `user_inputs` →
       * `structureToProposedPlan` → `llmPlanToPlanData`, and every one of those layers keeps only
       * the keys it knows — which is exactly how the goal cost, the test question and the watch
       * plan came to vanish between the document the owner read and the plan the analyzer grades
       * (see planCommitment.js for the four-costs-per-result receipt). Hand-threading a record
       * through six layers fails silently, and `campaignRecords.js` documents the last time it
       * did. This is ONE write, at the one point that holds both the strategy and the plan id.
       *
       * Non-fatal: a campaign that builds without its commitment is a worse campaign, not a
       * failed one, and the creatives below are the expensive half of this turn.
       */
      const built = getAdAndAngleCounts(emitted.plan_data || {}) || {};
      const commitment = buildCommitment({
        strategy,
        math: currentStrategy(record)?.math || null,
        versionN: record?.current || null,
        nowIso: new Date().toISOString(),
        // ⚠️ THE BASELINE IS WHAT SHIPPED, NOT WHAT WAS PROPOSED. The pipeline sizes its own ad
        // count and can land on a different one than the strategy asked for (that disagreement
        // is real, and the ad_count_note below tells the owner about it) — but it is a BUILD
        // inconsistency, not a change since launch. Baselining off the strategy made every later
        // read report drift on a campaign nobody had touched.
        builtSettings: currentSettings(emitted.plan_data || {}, { adCount: built.adCount, angleCount: built.angleCount }),
      });
      // Nothing priced a result, so there is no commitment. Said on the plan, so the draft tells
      // the owner there are no numbers yet instead of silently showing none.
      const withPromise = commitment ? withCommitment(emitted.plan_data || {}, commitment)
        : { ...(emitted.plan_data || {}), unpriced: true };
      // The watch-fors are seeded again off the commitment's numbers. The pipeline seeds them
      // before the commitment exists, and on a leads plan with no close rate that left no cost
      // row at all. Only before any read: after one, the thread is the analyzer's.
      const c = readCommitment(withPromise);
      const reseed = c && !(readLivingState(withPromise)?.analysis_count > 0)
        ? seedLivingState({
          objective: withPromise.objective,
          breakEvenCpaCents: c.side_check?.break_even_per_result_cents ?? c.break_even_per_result_cents ?? null,
          goalCostPerResultCents: c.goal_cost_per_result_cents,
          expectedCostPerResultCents: c.expected_cost_per_result_cents,
        })
        : null;
      const committed = reseed ? { ...withPromise, living_state: reseed } : withPromise;
      // The special ad categories the strategy declared, written as a declaration so push
      // sends exactly these (an empty list included) and the owner reviews them on the draft.
      const planData = Array.isArray(strategy.special_ad_categories)
        ? { ...committed, ...buildSpecialAdCategoriesUpdate(committed, normalizeSpecialAdCategories(strategy.special_ad_categories)) }
        : committed;
      if (planData !== (emitted.plan_data || {})) {
        await supabase
          .from("campaign_plans")
          .update({ plan_data: planData })
          .eq("id", planId)
          .eq("user_id", userId)
          .then(({ error }) => { if (error) console.warn("[build_campaign] plan write (commitment + special ad categories) failed:", error.message); })
          .catch((err) => console.warn("[build_campaign] plan write (commitment + special ad categories) failed:", err?.message));
      }
      const planResult = {
        plan_id: planId,
        plan_data: planData,
        campaign_entity_id: emitted.campaign_entity_id,
        campaign_name: emitted.campaign_name,
        // Forwarded from the emit, which is where the agent is actually created. Dropping it
        // here is how the owner would end up with a monitoring agent nobody told them about.
        ...(emitted.auto_agent && { auto_agent: emitted.auto_agent }),
      };
      const leadFormNote = leadFormNoteFor(planData);
      // A landing page research read is already in the strategy's findings, and saying it
      // again at the build repeats it. Only a check research never had is news.
      const landingPageNote = research?.sections?.page?.read ? null : buildDestinationCheckNote(planData);
      const pageLinkNote = pageLinkNoteFor(planData);
      const viabilityNote = viabilityNoteFor({ strategy, planData });
      const structureNote = structureNoteFor({ strategy, planData });
      const notes = {
        ...(viabilityNote && { viability_note: viabilityNote }),
        ...(structureNote && { structure_note: structureNote }),
        ...(leadFormNote && { lead_form_note: leadFormNote }),
        ...(pageLinkNote && { page_link_note: pageLinkNote }),
        ...(landingPageNote && { landing_page_note: landingPageNote }),
      };

      try {
        const { boxes, mapping } = seedStrategyBoxes({
          record,
          angles,
          assetMapping,
          referenceUrls: collectReferenceImageUrls({
            history: context.history,
            referenceImageUrls: context.referenceImageUrls,
          }),
          planLandingUrl: getPlanLandingUrl(planData) || null,
        });
        await writeDraft(supabase, userId, planId, boxes, {});

        const adCount = strategy.ads.length;
        const angleCount = new Set(strategy.ads.map((ad) => ad.angle.trim().toLowerCase())).size;
        await patchPhaseState(supabase, userId, planId, {
          proposed_plan: { ad_count: adCount, angles, asset_mapping: mapping, rationale: null, gaps: [], budget_math_note: null },
          confirmed_counts: { ad_count: adCount, angle_count: angleCount },
          hard_gaps: settledGaps(),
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
        // recorded strategy, so a brief that counts differently is said out loud.
        const planAdCount = getAdAndAngleCounts(planData).adCount;
        /**
         * ⚠️ ONLY THE PICTURES BLOT MAKES TAKE A FEW MINUTES. Dogfood 2026-09-29: an owner who
         * brought both of their own ads was told "the images are generating now", when both run
         * exactly as they shared them and were ready at once. Say what is actually happening.
         */
        const making = boxes.filter((b) => b?.provided_image?.use !== "drop_in").length;
        const pictures = making === 0
          ? "Every ad uses the owner's own picture as it is, so nothing is generating and the ads are ready now. "
          : making < boxes.length
            ? `${boxes.length - making} ad${boxes.length - making === 1 ? " uses" : "s use"} the owner's own picture as it is. The other ${making} ${making === 1 ? "picture is" : "pictures are"} generating now and take a few minutes. `
            : "The images are generating now and take a few minutes. ";
        return JSON.stringify({
          ...planResult,
          build_started: true,
          ad_count: adCount,
          angle_count: angleCount,
          say_to_user:
            "The draft is built and the campaign page beside them is showing it, so do NOT restate the plan. "
            + "Write the handoff: what you built, what decided it, what you assumed, what to fix before launch, what happens next. "
            + "If a viability_note came back, that goes in the handoff BEFORE the build summary: it is whether their money can come back, and they are about to spend it. "
            + pictures + "Nothing is on Meta and nothing is spending: "
            + "the owner checks the ads in the campaign panel, clicks Review, then Launch as Drafts in Meta, "
            + "which creates everything paused.",
          ...(planAdCount > 0 && planAdCount !== adCount && {
            ad_count_note:
              `The plan brief counts ${planAdCount} ads, and the recorded strategy has ${adCount}. `
              + `All ${adCount} ads are building. Tell the owner in one line so the brief's number doesn't surprise them.`,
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
