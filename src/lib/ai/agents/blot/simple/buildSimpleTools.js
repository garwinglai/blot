/**
 * Curated tool set for the Simplified Chat path — the "bring the LLM back" spike.
 *
 * The full pipeline composes 62 tools across 5 builders, gated by a phase machine.
 * This is the deliberate opposite: ~15 tools, no phase gates, all of one of three
 * kinds —
 *   1. GROUND A NUMBER (math + benchmarks) — so budget/CPA/viability stay honest.
 *   2. PERSONALIZE (consult the user's products, economics, brand, live campaign).
 *   3. DO REAL WORK (competitor research, web search, image gen/edit, Meta reads +
 *      mutations behind approval cards) and the ONE build_campaign output.
 *
 * Deliberately DROPPED vs. the full registry: request_intake_card (the slot-card
 * sequence), propose_campaign_start (the button handshake), ask_user / update_* /
 * extract_* (working_draft plumbing), acknowledge_* (phase transitions). The LLM
 * asks its own questions and decides its own next step.
 *
 * Same ctx contract as buildBlotTools, so it drops into runBlot unchanged.
 */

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
import { createFillCampaignDraftTool } from "./fillCampaignDraft";
import { createSearchInterestsTool } from "@/lib/ai/shared/searchInterestsTool";
import { createCreateLeadFormTool } from "@/lib/ai/shared/createLeadForm";
import { getPlanLeadDestination } from "@/lib/ads/plan/planAccessors";
import { createBuildCampaignTool } from "./buildCampaign";
import { createProposeAdScenesTool } from "./proposeAdScenes";
import { createConfirmAdScenesTool } from "./confirmAdScenes";
import { createDiagnoseCampaignTool } from "./diagnoseCampaign";
import { createSetCampaignGoalTool } from "./setCampaignGoal";
import { createConsultBusinessModelTool } from "./consultBusinessModel";
import { createConfirmAnglesTool } from "./confirmAngles";
import { createConsultOfferOptionsTool } from "./consultOfferOptions";
import { createConfirmOfferTool } from "./confirmOffer";
import { createConfirmCampaignDiagnosisTool } from "./confirmCampaignDiagnosis";
import { createGenerateRemainingCreativesTool } from "@/lib/ai/agents/blot/creativePhase/tools/generateRemainingCreatives";
import { createAddAdTool } from "@/lib/ai/agents/blot/creativePhase/tools/addAd";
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

export function buildSimpleTools(ctx = {}) {
  // 1. Ground a number — math is always available, every phase, no gate.
  const math = Object.fromEntries(
    Object.entries(createMathTools(ctx)).filter(
      ([name]) => !DUPLICATED_BY_BUDGET_ASSESSMENT.includes(name),
    ),
  );
  const drilldowns = createDrilldownTools(ctx);

  // 2. Personalize — read the user's products, economics, brand, live campaign.
  const consult = {
    consult_product_catalog: createConsultProductCatalogTool(ctx),
    consult_budget_assessment: createConsultBudgetAssessmentTool(ctx),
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
    map_pixel_events: createMapPixelEventsTool(ctx),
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
  const images = holdStudioToolsDuringBuild(buildImageTools(ctx), ctx);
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

  // "Add one more ad" asked for in chat. Same server path as the Ads page's
  // "Add ad" button, so the plan's ad count moves with the box and the change
  // lands in the edit ledger. Consent-gated by the prompt, not by the tool —
  // Blot gives its read on whether the extra ad is worth the budget split first.
  const addAd = ctx.plan && ctx.planId ? { add_ad: createAddAdTool(ctx) } : {};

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
    ...fillDraft,
    ...addAd,
    ...interestSearch,
    ...leadForm,
    ...restore,
    // THE STRATEGIST'S READ, between the budget and the angles. diagnose_campaign does
    // the reads itself and takes no "here is my read" parameter, so Blot cannot write a
    // diagnosis it never grounded; confirm records the owner's answer, including a
    // decline, which has to end the rung in state or it gets proposed at them again.
    // WHAT THIS CAMPAIGN IS FOR, before a single number is priced. Every figure in the
    // product — break-even, the learning floor, the projection — is computed FOR an
    // objective, and the budget tool defaults to SALES when nobody passes one. See
    // setCampaignGoal.js for the conversation that cost.
    // ⚠️ AND THE READ THAT COMES BEFORE IT. The goal beat's guidance tells Blot to
    // ground the objective in what the pixel records and what they have run before, and
    // both of those used to arrive two rungs later at the diagnosis. A prompt that asks
    // a model to read something it was never given produces a confident guess in the
    // shape of a reading — see consultBusinessModel.js.
    consult_business_model: createConsultBusinessModelTool(ctx),
    set_campaign_goal: createSetCampaignGoalTool(ctx),
    diagnose_campaign: createDiagnoseCampaignTool(ctx),
    confirm_campaign_diagnosis: createConfirmCampaignDiagnosisTool(ctx),
    // THE BUILD. One tool that emits the plan brief AND generates every creative
    // from a single yes — there is no separate "propose the plan" step and no
    // "Build the ads" button. generate_remaining_creatives is its partner: when a
    // build comes back with an empty box, it reruns ONLY the incomplete ones
    // through the same pipeline (angle-aware, no duplicates), resolving the
    // just-built plan from the conversation.
    // THE SECOND CREATIVE GATE (issue #8). Agreeing the angles used to be the last
    // word before build_campaign wrote a ~200-word image prompt per ad by itself and
    // spent credits on it. These two sit between: draft each picture, put it in chat,
    // and only record approval once the owner has actually said go. build_campaign
    // then renders from approved text and invents nothing.
    // THE ANGLES' TERMINAL ARTIFACT. Nothing recorded that angles were agreed, so the
    // rung never ended and the conversation looped back to them — live 2026-09-11, three
    // times in four minutes. It also restores the cross-angle uniqueness guard that was
    // deleted with the gated tool trio and never re-added.
    /**
     * THE OFFER'S OWN BEAT. Nothing in the product ever asked what promotion the owner
     * already runs: Blot derived one inside the angles message carrying a margin cost it
     * had estimated, and that estimate set break-even for the whole campaign. The pair
     * mirrors the angles rung — one tool prices the options, one records what was chosen.
     */
    consult_offer_options: createConsultOfferOptionsTool(ctx),
    confirm_offer: createConfirmOfferTool(ctx),
    confirm_angles: createConfirmAnglesTool(ctx),
    propose_ad_scenes: createProposeAdScenesTool(ctx),
    confirm_ad_scenes: createConfirmAdScenesTool(ctx),
    build_campaign: createBuildCampaignTool(ctx),
    generate_remaining_creatives: createGenerateRemainingCreativesTool(ctx),
  };
}
