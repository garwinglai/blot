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
 *   4. commit_propose is exposed only in plan_review.
 *   5. propose_plan_document is exposed only in emit.
 *   6. propose_plan_edit is exposed when an existing plan is in side-panel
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
import { createRefreshMetaDataTool } from "./refreshMetaData";

import { createProposePlanDocumentTool } from "@/lib/ai/tools/proposePlanDocument";
import { createProposePlanEditTool } from "@/lib/ai/tools/proposePlanEdit";
import { createConsultBrandContextTool } from "@/lib/ai/tools/consultBrandContext";
import { webSearchTool } from "@/lib/ai/tools/webSearch";

/**
 * @typedef {"gather" | "warnings_review" | "plan_review" | "emit"} Phase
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
  const planningPhases = phase === "gather" || phase === "warnings_review" || phase === "plan_review";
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

  // Edits to a saved plan via existing flow — kept available across phases
  // when the user has a plan open in the panel (post-emit edits).
  const planEdit = ctx.plan && ctx.planId
    ? { propose_plan_edit: createProposePlanEditTool(ctx) }
    : {};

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
    const allowIntakeCards = state.phase === "gather" || state.phase === "warnings_review";
    return {
      ...reading, ...conversation, ...planEdit,
      ...(allowIntakeCards ? intakeCards : {}),
    };
  }

  // plan_action / resume_planning — phase-gated writes.
  const updates = createUpdateInputTools(ctx);

  switch (state.phase) {
    case "gather": {
      // Field updates available; warnings + propose locked.
      // Filter out commit_propose + acknowledge_warnings — they only fire later.
      const { commit_propose, acknowledge_warnings, ...gatherUpdates } = updates;
      return { ...reading, ...conversation, ...intakeCards, ...gatherUpdates, ...planEdit };
    }
    case "warnings_review": {
      // Field updates still allowed (refining triggers gather→warnings recompute);
      // acknowledge_warnings exposed; commit_propose locked.
      const { commit_propose, ...warningsUpdates } = updates;
      return { ...reading, ...conversation, ...intakeCards, ...warningsUpdates, ...planEdit };
    }
    case "plan_review": {
      // Field updates still allowed (chat refinement); commit_propose exposed;
      // acknowledge_warnings already past — drop it.
      const { acknowledge_warnings, ...reviewUpdates } = updates;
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
  const planEdit = ctx.plan && ctx.planId
    ? { propose_plan_edit: createProposePlanEditTool(ctx) }
    : {};
  if (state.phase === "emit") {
    return {
      ...conversation,
      ...intakeCards,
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
    return { ...conversation, ...intakeCards, ...planEdit, ...commitProposeOnly };
  }
  return { ...conversation, ...intakeCards, ...planEdit };
}
