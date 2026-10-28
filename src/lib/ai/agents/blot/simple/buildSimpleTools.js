/**
 * The chat tool set: ground a number (math, benchmarks), read the owner's own data
 * (products, brand, live campaigns), and do real work (research, web, images, Meta reads
 * and approval-carded changes). The campaign tools are offered by step; see STEP_TOOLS.
 *
 * Same ctx contract as buildBlotTools, so it drops into runBlot unchanged.
 */

import { withOneBlot } from "../oneBlot/oneBlotTools";
import { createMathTools } from "@/lib/ai/agents/strategist/tools/mathTools";
import { createDrilldownTools } from "@/lib/ai/agents/strategist/tools/drilldownTools";
import { createConsultProductCatalogTool } from "@/lib/ai/agents/converse/tools/consultProductCatalog";
import { createConsultBudgetAssessmentTool } from "@/lib/ai/agents/converse/tools/consultBudgetAssessment";
import { createConsultBrandContextTool } from "@/lib/ai/agents/converse/tools/consultBrandContext";
import { createRequestBusinessAddressTool } from "@/lib/ai/agents/converse/tools/requestBusinessAddress";
import { createMapPixelEventsTool } from "@/lib/ai/agents/converse/tools/mapPixelEvents";
import { createConsultCampaignSummaryTool } from "@/lib/ai/agents/converse/tools/consultCampaignSummary";
import { createResearchCompetitorAdsTool } from "@/lib/ai/agents/converse/tools/researchCompetitorAds";
import { webSearchTool } from "@/lib/ai/shared/webSearch";
import { buildImageTools } from "@/lib/ai/agents/blot/imageTools/buildImageTools";
import { holdStudioToolsDuringBuild } from "@/lib/ai/agents/blot/imageTools/holdStudioToolsDuringBuild";
import { buildAnalystTools } from "@/lib/ai/agents/analyst/buildTools";
import { createProposePlanEditTool } from "@/lib/ai/shared/proposePlanEdit";
import { createReevaluatePlanTool } from "./reevaluatePlan";
import { createSettlePlanItemTool } from "./settlePlanItem";
import { createReviseGoalTool } from "./reviseGoal";
import { createFillCampaignDraftTool } from "./fillCampaignDraft";
import { createSearchInterestsTool } from "@/lib/ai/shared/searchInterestsTool";
import { createCreateLeadFormTool } from "@/lib/ai/shared/createLeadForm";
import { getPlanLeadDestination } from "@/lib/ads/plan/planAccessors";
import { createBuildCampaignTool } from "./buildCampaign";
import { createProposeStrategyTool } from "./proposeStrategy";
import { createProposeAngleOptionsTool, createRecordAngleChoiceTool, createAddAngleOptionsTool, createShowAnglePickerTool } from "./proposeAngleOptions";
import { createProposeConceptsTool, createRecordConceptChoiceTool } from "./proposeConcepts";
import { PHASES, inCampaignFlow } from "@/lib/ads/campaignFlow/phase";
import { createGenerateRemainingCreativesTool } from "@/lib/ai/agents/blot/creativePhase/tools/generateRemainingCreatives";
import { createAddAdTool } from "@/lib/ai/agents/blot/creativePhase/tools/addAd";
import { createBuildAdFromIdeaTool } from "@/lib/ai/agents/blot/creativePhase/tools/buildAdFromIdea";
import { createSaveProductDetailsTool } from "./saveProductDetails";
import { createSaveMarketPreferencesTool } from "./saveMarketPreferences";
import { createSavePeoplePreferenceTool } from "./savePeoplePreference";
import { createSaveProofPointTool } from "./saveProofPoint";
import { createRestoreRecommendationTool } from "./restoreRecommendation";
import { createInspectWebsiteTool } from "./inspectWebsite";
import { createOpenPageAnalysisTool } from "./openPageAnalysis";
import { LANDING_PAGE_ENABLED } from "@/lib/ads/landing/landingPageEnabled";
import { createCritiqueCreativeTool } from "./critiqueCreative";

// Math tools whose ANSWER consult_budget_assessment already returns, from the same
// functions, in the same call.
//
//   compute_break_even        → breakEvenCPA / breakEvenROAS / break_even_cpa_display.
//                               The budget tool's version is strictly better: it nets
//                               the price of VAT first (netOfTax), which this one does
//                               not, so in a tax-inclusive market this tool was the
//                               one giving the optimistic ceiling.
//   check_learning_viability  → `viability`, from the very same
//                               learningPhaseViabilityCheck() call.
//
// Keeping them cost a full model round trip each to re-derive a number already sitting
// in a tool result the model had read. Every step is a fresh prefill of a ~52k prefix
// plus its own reasoning pass, which measured at roughly 25-30s apiece.
//
// ⚠️ get_industry_benchmarks IS NOT ONE OF THESE and must stay. It runs
// resolveBenchmarks — a 7-layer cascade that starts at THIS product's own account
// history (L1) and this brand's (L2). consult_budget_assessment only calls
// lookupIndustryBenchmarks, which is layer 6, industry-pooled. Dropping it would
// trade a real grounding layer for a round trip.
const DUPLICATED_BY_BUDGET_ASSESSMENT = ["compute_break_even", "check_learning_viability"];

/**
 * ...AND NONE OF THE PRICING MATH OR THE DRILLDOWNS WHILE A CAMPAIGN IS BEING BUILT, for the
 * reason the consult tools below are held back. Research has already priced this campaign
 * (priceCampaign weighs the account's own history against the category), read the pixel and the
 * past campaigns, and the goal and expected cost are made once from that. These tools price from
 * whatever cost the model hands them.
 *
 * ⚠️ MEASURED 2026-10-02, TWICE OVER. The slow research turns (40-83s against 10-14s) were Blot
 * calling these mid-reply, 3-6 model steps of ~34k tokens each. And with only the benchmark
 * tool held back, it chained the rest from its own guess: "at a target of roughly $30 per trial
 * start, $200/day aims for 45-50 a week", on a product research had priced at $49, in front of
 * an owner who decides from that line. After the build (review), every one of them is back.
 */
const ANSWERED_BY_RESEARCH = [
  "get_industry_benchmarks", "map_pixel_events",
  "compute_min_daily_budget", "recommend_test_size", "project_profitability", "pick_optimization_event",
  "calibrate_metrics", "get_seasonality_multiplier", "project_outcome_at_budget",
  "get_top_products", "get_past_winning_angles", "get_product_cohort_metrics",
];

export function buildSimpleTools(ctx = {}) {
  // 1. Ground a number — math is always available, every phase, no gate.
  const building = inCampaignFlow(ctx.campaignPhase);
  const math = Object.fromEntries(
    Object.entries(createMathTools(ctx)).filter(
      ([name]) => !DUPLICATED_BY_BUDGET_ASSESSMENT.includes(name) && !(building && ANSWERED_BY_RESEARCH.includes(name)),
    ),
  );
  const drilldowns = Object.fromEntries(
    Object.entries(createDrilldownTools(ctx)).filter(([name]) => !(building && ANSWERED_BY_RESEARCH.includes(name))),
  );

  // 2. Personalize — read the user's products, economics, brand, live campaign.
  const consult = {
    // While a campaign is being built, research has already read and priced what these
    // answer, and a second answer could disagree with the one the strategy stands on.
    ...(!building && {
      consult_product_catalog: createConsultProductCatalogTool(ctx),
      consult_budget_assessment: createConsultBudgetAssessmentTool(ctx),
    }),
    consult_brand_context: createConsultBrandContextTool(ctx),
    ...(ctx.metaAccessToken && {
      consult_campaign_summary: createConsultCampaignSummaryTool(ctx),
    }),
    // Write-back: persist economics the user states (margin/AOV/price/cost/etc.)
    // to the product record so the deterministic math tools stop reading 0%
    // placeholders and dead-ending at plan-build.
    save_product_details: createSaveProductDetailsTool(ctx),
    // Write-back for the two market facts Blot has to ask for rather than
    // read: whether prices include VAT (break-even is wrong without it) and
    // which language the ads should be written in.
    save_market_preferences: createSaveMarketPreferencesTool(ctx),
    save_people_preference: createSavePeoplePreferenceTool(ctx),
    // Write-back for a credential the owner states (customer count, certification,
    // badge, review score). Gates the proof shot, which is otherwise unavailable —
    // a count nobody stated is a count the model would invent. See proofInventory.js.
    save_proof_point: createSaveProofPointTool(ctx),
    // Ask for the business address when Blot decides a campaign should run on a
    // local radius — renders the inline address card. The confirmed address
    // rides back campaign-scoped so the plan can target it.
    request_business_address: createRequestBusinessAddressTool(),
    // Ungated ON PURPOSE, unlike consult_campaign_summary above: the tool needs
    // to run even with no Meta connection, because "you have no pixel because
    // you have no Meta account, here's the link" is the useful answer in that
    // case. What used to be ungated was the CARD. See mapPixelEvents.js.
    ...(!building && { map_pixel_events: createMapPixelEventsTool(ctx) }),
  };

  // 3. Real work — research, web, image gen/edit, Meta reads + mutations.
  // ctx carries this conversation's earlier pulls (ctx.priorResearch), so a
  // repeat of the same search is served from the thread instead of bought again.
  const research = { research_competitor_ads: createResearchCompetitorAdsTool(ctx) };
  const search = { web_search: webSearchTool };
  // See the owner's own site: open + screenshot any URL they paste and analyze it (reuses the
  // analyzer's scrape/tile/vision primitive). Ungated — this is a general-chat capability, not a
  // campaign-pinned one, so the owner can ask "analyze my website" from any thread.
  // ...and pin what it found onto the page, so the owner is shown the spot rather than told about
  // it. Same model, one turn, so the marks can't disagree with the prose.
  const website = {
    inspect_website: createInspectWebsiteTool(ctx),
    // ...and the sibling that hands them the DOOR rather than reading the page here. A full
    // analysis is fourteen screenshots, a speed measurement and a vision call, and in chat all of
    // it arrives as a paragraph — the panel renders the page beside its findings, on both devices,
    // each one clickable to the part of the page it is about. Chat's job is to get them there with
    // the address filled in, then be where they ask about what it found.
    //
    // ⚠️ GONE WITH THE PANEL'S RAIL ROW, AND IT HAS TO GO. This tool's entire output is a button
    // that opens the Landing Page panel, so leaving it in while the panel is not a destination
    // would have chat handing people a door to a room the menu no longer admits to having. The
    // prompt block that teaches it is gated by the same flag — a tool removed from under a prompt
    // still describing it is how a model ends up calling something that is not there. See
    // landingPageEnabled.js.
    //
    // ⚠️ inspect_website IS NOT GATED, DELIBERATELY. It reads a page and answers in the reply; it
    // opens no panel and leaves nothing behind, so "review my homepage" still works in chat. The
    // analyst's recheck_landing_page and the campaign build's own read are untouched too.
    ...(LANDING_PAGE_ENABLED ? { open_page_analysis: createOpenPageAnalysisTool(ctx) } : {}),
  };
  // Actually LOOK at a creative the owner shared and critique it. Ungated: they
  // can ask "what do you think of this ad?" from any thread, campaign or not.
  // The shared-image vision read is a router (ad_ready / seed-or-not), not a
  // critic — without this tool Blot gives design feedback off a one-line
  // classification. Handles video too (Gemini watches it; Claude can't).
  const critique = { critique_creative: createCritiqueCreativeTool(ctx) };
  // Studio image tools. On a campaign-build turn the four that MAKE an ad hand
  // back a redirect instead of running: build_campaign owns a campaign's
  // creatives, and an ad hand-made in chat is bound to nothing. See
  // holdStudioToolsDuringBuild for the turn it cost.
  const images = withOneBlot(holdStudioToolsDuringBuild(buildImageTools(ctx), ctx), ctx);
  // Analyst: list_campaigns, plus action tools (pause / scale / resume /
  // duplicate / archive) when a campaign is in scope, else the picker. Mutations
  // all surface as approval cards (human-in-the-loop). Analysis itself is NOT a
  // chat tool — the picker opens the campaign panel and the owner runs it there.
  const analyst = buildAnalystTools("analyze", ctx);

  // The single structured output. Edit-an-open-plan stays available too.
  const planEdit =
    ctx.plan && ctx.planId ? { propose_plan_edit: createProposePlanEditTool(ctx) } : {};

  // Re-check the plan's strategy after a MANUAL edit (fired by a hidden turn from
  // the brief UI). Runs the grounded rethink and puts up a follow-ons card.
  const reevaluate =
    ctx.plan && ctx.planId ? { reevaluate_plan: createReevaluatePlanTool(ctx) } : {};

  // Fill in a draft the OWNER is building by hand. Writes straight through, no
  // approval card — see fillCampaignDraft's header for why that is right HERE
  // and nowhere else. Only offered on a manual draft that has not been pushed:
  // on a Blot-authored plan the card is the correct gate, and on a pushed plan
  // there is nothing left to fill in.
  const fillDraft =
    ctx.plan && ctx.planId && ctx.plan.source === "manual" && ctx.planStatus !== "pushed"
      ? { fill_campaign_draft: createFillCampaignDraftTool(ctx) }
      : {};

  // Re-set what one result should cost, when the owner's evidence beats what the goal rests on.
  // ⚠️ NOT success_metrics.target_cpa_cents, which propose_plan_edit can already change and which
  // the analyzer does not grade against. See reviseGoal.
  const reviseGoal =
    ctx.plan && ctx.planId ? { revise_goal: createReviseGoalTool(ctx) } : {};

  // Mark one of the plan's own open items handled, once the owner has fixed it and Blot has
  // checked. A note, not a change — see settlePlanItem for why it carries no approval card.
  const settleItem =
    ctx.plan && ctx.planId ? { settle_plan_item: createSettlePlanItemTool(ctx) } : {};

  // "Add one more ad" asked for in chat. Same server path as the Ads page's
  // "Add ad" button, so the plan's ad count moves with the box and the change
  // lands in the edit ledger. Consent-gated by the prompt, not by the tool —
  // Blot gives its read on whether the extra ad is worth the budget split first.
  // An added ad is built from an idea the owner picks (propose_ad_ideas → build_ad_from_idea).
  const addAd = ctx.plan && ctx.planId ? { add_ad: createAddAdTool(ctx), build_ad_from_idea: createBuildAdFromIdeaTool(ctx) } : {};

  // Resolve interest terms to real Meta ids while discussing a new ad set's
  // targeting, so an add_ad_set proposal can carry actual interests. Needs an
  // editable plan in scope + a Meta connection to search the taxonomy.
  const interestSearch =
    ctx.plan && ctx.planId && ctx.metaAccessToken
      ? { search_interests: createSearchInterestsTool(ctx) }
      : {};

  // Instant Form creation — only when there's a leads plan running the in-ad
  // form destination. The tool creates the Meta form + pins it to the plan so
  // push can attach it. Gated tight so it doesn't clutter non-leads turns.
  const leadForm =
    ctx.plan && ctx.planId && ctx.metaAccessToken
      && (ctx.plan.objective === "OUTCOME_LEADS" || ctx.plan.objective === "LEADS")
      && getPlanLeadDestination(ctx.plan) === "INSTANT_FORM"
      ? { create_lead_form: createCreateLeadFormTool(ctx) }
      : {};

  // Restore a dismissed recommendation back to the active moves — only when a specific
  // recommendation is in focus this turn (the owner clicked "Ask Blot" on a report card).
  const restore =
    ctx.focusRecommendationId ? { restore_recommendation: createRestoreRecommendationTool(ctx) } : {};

  return {
    ...math,
    ...drilldowns,
    ...consult,
    ...research,
    ...search,
    ...website,
    ...critique,
    ...images,
    ...analyst,
    ...planEdit,
    ...reevaluate,
    ...settleItem,
    ...reviseGoal,
    ...fillDraft,
    ...addAd,
    ...interestSearch,
    ...leadForm,
    ...restore,
    ...campaignTools(ctx),
    // Reruns only the ads that came back empty after a build.
    generate_remaining_creatives: createGenerateRemainingCreativesTool(ctx),
  };
}

// The campaign steps each get only the tools their work needs, so a step can't be
// skipped by a tool that belongs to a later one.
/**
 * ⚠️ ONE TABLE, NAME AND FACTORY TOGETHER. This was two — a list of names per phase and a
 * separate map of name to factory — and they could disagree. Live 2026-09-21: the assets
 * step's tool was deleted, its factory entry went, its NAME stayed, and every turn that
 * reached that step died on `STEP_TOOL_FACTORIES[name] is not a function`. The owner saw a
 * console error the moment they answered the goal question.
 *
 * Nothing here can drift now: a name that exists has a factory because it IS the factory's
 * key, and deleting a tool deletes both halves in one edit. The same lesson as
 * campaignRecords.js — two lists that must agree are one list waiting to be wrong.
 *
 * ⚠️ A STEP WITH NO TOOLS IS ABSENT FROM THIS TABLE, NOT PRESENT AND EMPTY. Intake,
 * product, gaps and images all close in advanceCampaignFlow, on the server, before the
 * turn's prompt exists — a tool cannot close them, because the phase and the tool set are
 * both fixed before the model runs.
 *
 * ⚠️ THE BUILD STEP HOLDS BOTH OF ITS TOOLS, AND THAT IS THE ONE-SHOT. Writing the
 * strategy and building it used to be two steps with the owner's approval between them;
 * owner call 2026-09-18 removed the approval, so Blot calls them back to back.
 *
 * ⚠️ NO CHOICE STEP HOLDS build_campaign. The angle and concept steps each end on the
 * owner's pick; a build tool there would let a turn skip it.
 */
const STEP_TOOLS = {
  /**
   * The angle step also holds propose_concepts: once the owner picks, the same turn records
   * the pick and puts the concepts up, so they never wait a turn to see what comes next.
   * mergeConversationKey updates the in-memory conversation, so the second tool reads the
   * pick the first one wrote.
   */
  [PHASES.ANGLE_PICK]: {
    propose_angle_options: createProposeAngleOptionsTool,
    record_angle_choice: createRecordAngleChoiceTool,
    propose_concepts: createProposeConceptsTool,
    add_angle_options: createAddAngleOptionsTool,
    show_angle_picker: createShowAnglePickerTool,
  },
  [PHASES.CONCEPTS]: { propose_concepts: createProposeConceptsTool, record_concept_choice: createRecordConceptChoiceTool },
  [PHASES.BUILD]: { propose_strategy: createProposeStrategyTool, build_campaign: createBuildCampaignTool },
};

function campaignTools(ctx) {
  const factories = STEP_TOOLS[ctx.campaignPhase] || {};
  return Object.fromEntries(Object.entries(factories).map(([name, make]) => [name, make(ctx)]));
}
