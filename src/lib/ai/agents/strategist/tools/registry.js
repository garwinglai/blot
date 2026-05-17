/**
 * Phase-gated tool registry — assembles the strategist's tool set per turn
 * based on (phase, intent) so the LLM literally cannot call out-of-phase
 * tools. Belt + suspenders to prompt-side phase context.
 *
 * Algorithm:
 *   1. read-only baseline (math, drill-down, consult, web_search) is exposed
 *      across all phases + intents — the agent can reason regardless.
 *   2. update_* tools (writes to user_inputs) require plan_action /
 *      resume_planning intent.
 *   3. acknowledge_warnings is exposed only in warnings_review.
 *   4. acknowledge_recommendations is exposed only in recommendations_review.
 *   5. commit_propose is exposed only in plan_review.
 *   6. propose_plan_document is exposed only in emit.
 *   7. propose_plan_edit is exposed when an existing plan is in side-panel
 *      context (post-emit), regardless of phase.
 *
 * Parallels the existing `index.js`'s `buildStrategistTools` (which Path B
 * still uses). Phase 7 swaps the runner to call this registry instead.
 */

import { createMathTools } from "./mathTools";
import { createDrilldownTools } from "./drilldownTools";
import { createConversationTools } from "./conversationTools";
import { createUpdateInputTools } from "./updateInputs";
import { createIntakeCardTools } from "./requestIntakeCard";
import { createIntakeWizardTools } from "./requestIntakeWizard";
import { createRefreshMetaDataTool } from "./refreshMetaData";

import { createProposePlanDocumentTool } from "@/lib/ai/tools/proposePlanDocument";
import { createProposePlanEditTool } from "@/lib/ai/shared/proposePlanEdit";
import { createConsultBrandContextTool } from "@/lib/ai/agents/converse/tools/consultBrandContext";
import { webSearchTool } from "@/lib/ai/shared/webSearch";

/**
 * @typedef {"gather" | "warnings_review" | "recommendations_review" | "plan_review" | "emit"} Phase
 * @typedef {"plan_action" | "plan_question" | "educational" | "off_topic" | "resume_planning"} Intent
 */

/**
 * Always-on read tools — exposed across every phase + intent. Number-only
 * policy is enforced by the system prompt (you can READ benchmarks any time;
 * you cannot WRITE numbers into a plan without the user's tool inputs).
 */
function readOnlyTools(ctx, { phase } = {}) {
  const math = createMathTools(ctx);
  // compute_break_even and compute_target_cpa are deterministically computed
  // every turn into the [Budget recommendation] block at the top of the
  // system prompt. Letting the LLM call them in gather/warnings_review/
  // plan_review created a competing source of truth: the LLM grabbed the
  // tool's return value (e.g. target_cpa $126) and substituted it for
  // projected_cpa in the budget math, producing chat that contradicted the
  // card. Strip them in those phases — they remain available in emit /
  // educational / off_topic / plan_question for ad-hoc what-if math.
  const planningPhases = phase === "gather" || phase === "warnings_review" || phase === "recommendations_review" || phase === "plan_review";
  const filteredMath = planningPhases
    ? Object.fromEntries(Object.entries(math).filter(([k]) => k !== "compute_break_even" && k !== "compute_target_cpa"))
    : math;
  const drilldowns = createDrilldownTools(ctx);
  const consult = { consult_brand_context: createConsultBrandContextTool(ctx) };
  const search = { web_search: webSearchTool };
  // refresh_meta_data is exposed in ALL phases — when the user mentions an
  // external Meta change ("I just paused my campaign"), the LLM should be
  // able to call this regardless of whether we're in gather/warnings/review.
  // The tool itself doesn't write working_draft (only invalidates Meta cache),
  // so it's read-only-from-strategist-perspective.
  const refreshMeta = { refresh_meta_data: createRefreshMetaDataTool(ctx) };
  // Same compute_break_even / compute_target_cpa exclusion as warnings_review /
  // plan_review — those phases already have the numbers inline in the prompt,
  // and a competing tool-side source caused the "card vs. chat number drift"
  // bug. recommendations_review inherits the same numbers (plan hasn't been
  // generated yet, but break-even / target_cpa come from the budget cascade
  // which is unaffected by recommendations gating).
  return { ...filteredMath, ...drilldowns, ...consult, ...search, ...refreshMeta };
}

/**
 * Build the tool set for a given (phase, intent).
 *
 * @param {Object} ctx — runtime context: { supabase, userId, conversationId, brandKit, businessProfile, emitSSE, plan, planId, ... }
 * @param {{ phase: Phase, intent: Intent }} state
 * @returns {Record<string, import("ai").Tool>}
 */
export function buildToolsForPhase(ctx, state) {
  const reading = readOnlyTools(ctx, { phase: state.phase });
  const conversation = createConversationTools(ctx);
  const intakeCards = createIntakeCardTools(ctx);
  // request_intake_wizard rides alongside request_intake_card — same phase
  // gating (only when intake cards are exposed). The LLM picks between them
  // per turn: single-gap → card, multi-gap → wizard.
  const intakeWizard = createIntakeWizardTools(ctx);

  // Edits to a saved plan via existing flow — kept available across phases
  // when the user has a plan open in the panel (post-emit edits).
  const planEdit = ctx.plan && ctx.planId
    ? { propose_plan_edit: createProposePlanEditTool(ctx) }
    : {};

  // Fused-emit short-circuit: when runStrategist already wrote the plan row
  // (path B pre-stream) the LLM doesn't need write tools this turn — the
  // CampaignLinkCard is already on the way. Hand it read-only + chat so it
  // can write a brief handoff and move on.
  if (ctx.planAlreadyEmitted) {
    return { ...reading, ...conversation, ...planEdit };
  }

  // Educational / off-topic / plan_question — read-only writes. No update_*,
  // no commit, no propose. BUT intake cards stay exposed when we're in
  // gather phase: surfacing a card is a UI prompt, not a write — the actual
  // working_draft mutation happens on user submit. Without this, a HARD gap
  // remaining after a 'Product picked. What's next?' trigger message (which
  // classifies as plan_question by tone) leaves the LLM stuck calling
  // ask_user instead of surfacing the matching card. Same logic for
  // warnings_review — soft warnings often spawn questions the user might
  // phrase as questions, but the cards still need to be surface-able.
  if (state.intent === "educational" || state.intent === "off_topic" || state.intent === "plan_question") {
    const allowIntakeCards = state.phase === "gather" || state.phase === "warnings_review" || state.phase === "recommendations_review";
    return {
      ...reading, ...conversation, ...planEdit,
      ...(allowIntakeCards ? { ...intakeCards, ...intakeWizard } : {}),
    };
  }

  // plan_action / resume_planning — phase-gated writes.
  const updates = createUpdateInputTools(ctx);

  switch (state.phase) {
    case "gather": {
      // Field updates available; ack tools + propose locked.
      const { commit_propose, acknowledge_warnings, acknowledge_recommendations, ...gatherUpdates } = updates;
      return { ...reading, ...conversation, ...intakeCards, ...intakeWizard, ...gatherUpdates, ...planEdit };
    }
    case "warnings_review": {
      // Field updates still allowed (refining triggers gather→warnings recompute);
      // acknowledge_warnings exposed; commit_propose + acknowledge_recommendations locked.
      const { commit_propose, acknowledge_recommendations, ...warningsUpdates } = updates;
      return { ...reading, ...conversation, ...intakeCards, ...intakeWizard, ...warningsUpdates, ...planEdit };
    }
    case "recommendations_review": {
      // Field updates still allowed — user might refine in chat instead of
      // via panel ("change product to X"). acknowledge_recommendations exposed
      // so the LLM can transition into plan generation when the user proceeds.
      // commit_propose + acknowledge_warnings locked — both fire in other phases.
      const { commit_propose, acknowledge_warnings, ...recsUpdates } = updates;
      return { ...reading, ...conversation, ...intakeCards, ...intakeWizard, ...recsUpdates, ...planEdit };
    }
    case "plan_review": {
      // Field updates still allowed (chat refinement); commit_propose exposed;
      // ack tools already past — drop them.
      const { acknowledge_warnings, acknowledge_recommendations, ...reviewUpdates } = updates;
      return { ...reading, ...conversation, ...reviewUpdates, ...planEdit };
    }
    case "emit": {
      // Final emit — propose_plan_document exposed, all updates locked.
      return {
        ...reading,
        ...conversation,
        ...planEdit,
        propose_plan_document: createProposePlanDocumentTool(ctx),
      };
    }
    default:
      return { ...reading, ...conversation, ...planEdit };
  }
}

/**
 * Restricted tool set for the multi-step fallback. Drops every data-fetch
 * tool (math, drilldown, web_search, consult_*) so the agent can't loop
 * indefinitely. Keeps the SURFACING tools (ask_user, request_panel,
 * request_intake_card, propose_plan_document) so the LLM can still wrap
 * the turn with a card / question / plan when it stalled mid-stream.
 *
 * Without request_intake_card here, an LLM that called an update_* tool
 * and then stalled would trigger the fallback, try to surface the next
 * gap's card, find the tool missing, and end the turn with empty content
 * — exactly the "no card showed up" symptom we hit in dogfood.
 */
export function buildFallbackToolsForPhase(ctx, state) {
  const conversation = createConversationTools(ctx);
  const intakeCards = createIntakeCardTools(ctx);
  const intakeWizard = createIntakeWizardTools(ctx);
  const planEdit = ctx.plan && ctx.planId
    ? { propose_plan_edit: createProposePlanEditTool(ctx) }
    : {};
  // Same fused-emit short-circuit as the main path — no write tools when
  // the plan was already written server-side this turn.
  if (ctx.planAlreadyEmitted) {
    return { ...conversation, ...planEdit };
  }
  if (state.phase === "emit") {
    return {
      ...conversation,
      ...intakeCards,
      ...intakeWizard,
      ...planEdit,
      propose_plan_document: createProposePlanDocumentTool(ctx),
    };
  }
  // plan_review fallback needs commit_propose. Without it, the LLM in
  // fallback can't transition the plan to emit phase and falls through to
  // request_intake_card (re-surfacing budget_schedule) — the dogfood
  // "budget loop after push" bug. The main loop already exposes
  // commit_propose in plan_review; fallback was incorrectly omitting it.
  if (state.phase === "plan_review") {
    const updates = createUpdateInputTools(ctx);
    const commitProposeOnly = updates.commit_propose
      ? { commit_propose: updates.commit_propose }
      : {};
    return { ...conversation, ...intakeCards, ...intakeWizard, ...planEdit, ...commitProposeOnly };
  }
  // recommendations_review fallback needs acknowledge_recommendations so a
  // user "let's see the plan" turn that stalls mid-stream still has the
  // transition tool available. Without this, the fallback would loop the
  // user back to a card.
  if (state.phase === "recommendations_review") {
    const updates = createUpdateInputTools(ctx);
    const ackOnly = updates.acknowledge_recommendations
      ? { acknowledge_recommendations: updates.acknowledge_recommendations }
      : {};
    return { ...conversation, ...intakeCards, ...intakeWizard, ...planEdit, ...ackOnly };
  }
  return { ...conversation, ...intakeCards, ...intakeWizard, ...planEdit };
}
