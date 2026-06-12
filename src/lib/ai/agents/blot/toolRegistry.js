/**
 * Unified Blot agent tool registry.
 *
 * Composes existing strategist + analyst + converse tool builders into a
 * single flat registry, gated by present context. Each existing tool stays
 * exactly where it lives today — this is a façade, not a rewrite. Once the
 * unified agent is the production path, the per-agent tool barrels can be
 * collapsed; for now they're untouched so the old path keeps working.
 *
 * Gating dimensions (read off the route handler's assembled context):
 *   - hasWorkingDraft    → planning tools (intake cards, update inputs, propose plan)
 *   - hasCampaignContext → campaign-action tools (pause/scale/resume/duplicate/etc.)
 *   - always-on          → read tools, math, web search, brand context, guardrails
 */

import { buildToolsForPhase } from "@/lib/ai/agents/strategist/tools/registry";
import { buildAnalystTools } from "@/lib/ai/agents/analyst/buildTools";
import { buildConverseTools } from "@/lib/ai/agents/converse/buildTools";
import { createSuggestNewCampaignTool } from "@/lib/ai/agents/strategist/tools/suggestNewCampaign";
import { buildCreativePhaseTools } from "./creativePhase/tools";
import { buildImageTools } from "./imageTools/buildImageTools";

/**
 * Build the tool set for this turn.
 *
 * @param {Object} ctx — runtime context (supabase, userId, conversationId, brandKit, ...)
 * @param {Object} state
 * @param {boolean} state.hasWorkingDraft     — plan in progress for this conversation
 * @param {boolean} state.hasCampaignContext  — campaign is in scope this turn
 * @param {string}  [state.phase]             — strategist phase if plan is in progress
 * @param {string}  [state.intent]            — strategist intent if plan is in progress
 * @returns {Record<string, import("ai").Tool>}
 */
export function buildBlotTools(ctx, state = {}) {
  const { hasWorkingDraft, hasCampaignContext, phase, intent } = state;

  // Both analyst and converse buildTools internally check context.hasCampaignContext
  // to decide whether to register campaign-action tools (pause/scale/resume/etc.)
  // vs the picker (ask_campaign_for_action). Propagate the flag through ctx so
  // tool factories see the same gating signal the route handler uses today.
  const ctxWithFlags = { ...ctx, hasCampaignContext: !!hasCampaignContext };

  const planning = hasWorkingDraft
    ? buildToolsForPhase(ctxWithFlags, {
        phase: phase || "gather",
        intent: intent || "plan_action",
      })
    : {};

  // analyst tools (list_campaigns, analyze_ad_performance + action tools when
  // hasCampaignContext) are always-on. When no campaign is in scope, the
  // analyst's ask_campaign_for_action picker takes over for action requests.
  const analyst = buildAnalystTools("analyze", ctxWithFlags);

  // Converse tools (consult_*) are always-on for read access.
  const converse = buildConverseTools(ctxWithFlags);

  // Creative-phase tools (propose / revise / confirm / generate / regenerate /
  // propose_field / request_asset) — only register when this conversation is
  // in the creative phase (plan approved, not yet pushed). Empty object on
  // every other turn so the LLM doesn't see them as available. Chat is
  // advisor + generator here; the form handles direct field edits.
  const creativePhase = buildCreativePhaseTools(ctxWithFlags);

  // Image Studio tools (edit_image, remove_background, generate_ad,
  // upscale_image) — always-on. The LLM only calls them when the user has an
  // attached image / product + a relevant request; tool descriptions handle
  // routing, and a missing FAL key surfaces as a clean tool error.
  const imageStudio = buildImageTools(ctxWithFlags);

  // suggest_new_campaign — only register when this conversation already has a
  // plan (in progress OR saved). It lets Blot surface a "start a new chat"
  // button when the user pivots to a different product/campaign, keeping each
  // campaign in its own conversation. Off on cold/no-plan turns so the LLM
  // can't fire it before a plan exists.
  const hasPlanInConversation = hasWorkingDraft || !!ctx.plan || !!state.hasPlanInConversation;
  const newCampaign = hasPlanInConversation
    ? { suggest_new_campaign: createSuggestNewCampaignTool() }
    : {};

  // Last-write-wins so planning-phase overrides for math tools take precedence
  // when a plan is in progress (matches strategist's existing semantics).
  return {
    ...converse,
    ...analyst,
    ...planning,
    ...creativePhase,
    ...imageStudio,
    ...newCampaign,
  };
}
