/**
 * Unified Blot agent runner (scaffold).
 *
 * NOT YET WIRED TO PRODUCTION. The route handler still forks between
 * runStrategist / streamHandler based on classifyMode. This runner is the
 * target for the BLOT_UNIFIED_AGENT env-flag cutover once the eval harness
 * (Phase 1 Day 4) is green.
 *
 * Implementation strategy:
 *   1. Compute state slice (hasWorkingDraft, hasCampaignContext, etc.)
 *   2. Build prompt via buildBlotPrompt
 *   3. Build tools via buildBlotTools(ctx, state)
 *   4. Stream via the same Vercel AI SDK loop the strategist uses
 *   5. Persist assistant message, working_draft updates, etc.
 *
 * The streaming loop and tool-call handling will lift from runStrategist —
 * that orchestration is already battle-tested. Plan: extract the streaming
 * primitive (currently embedded in runStrategist) into shared/chatRuntime/
 * so both runners can share it without duplication.
 */

import { buildBlotPrompt } from "./systemPrompt";
import { buildBlotTools } from "./toolRegistry";

/**
 * Compute the state slice the tool registry and prompt builder need.
 * Pure function — pulls everything from the route handler's assembled context.
 */
export function computeBlotState({ conversation, hasCampaignContext, phase, intent }) {
  const workingDraft = conversation?.metadata?.working_draft || null;
  return {
    hasWorkingDraft: !!workingDraft,
    hasCampaignContext: !!hasCampaignContext,
    workingDraft,
    phase: phase || (workingDraft ? "gather" : null),
    intent: intent || (workingDraft ? "plan_action" : null),
  };
}

/**
 * Main entry point. Mirrors runStrategist's signature so the route handler
 * can fork between the two with minimal diff.
 *
 * @throws {Error} until the streaming loop lift is complete (Phase 1 Day 2-3).
 */
export async function runBlot(args) {
  const state = computeBlotState({
    conversation: args.conversation,
    hasCampaignContext: args.hasCampaignContext,
    phase: args.phase,
    intent: args.intent,
  });

  const systemPrompt = buildBlotPrompt({
    workingDraft: state.workingDraft,
    campaignContext: args.campaignContext || "",
    panel: args.pageContext?.panel || null,
    panelExtras: args.pageContext?.extras || "",
    pageSwitch: args.pageSwitch || null,
    notificationCtx: args.conversation?.metadata?.notification_context || null,
    businessContext: args.businessContext || "",
    knowledgeBlocks: args.knowledgeBlocks || "",
  });

  const ctx = {
    supabase: args.supabase,
    userId: args.userId,
    conversationId: args.conversationId,
    brandKit: args.brandKit,
    businessProfile: args.businessProfile,
    emitSSE: args.emitSSE,
    plan: args.plan || null,
    planId: args.planId || null,
    mode: state.hasWorkingDraft ? "plan" : "converse",
  };

  const tools = buildBlotTools(ctx, state);

  // Scaffold guard — actual streaming loop lifts from runStrategist in next pass.
  // Returning the assembled artifacts lets unit tests verify prompt+tool wiring
  // without spinning up an LLM call. Production callers MUST NOT hit this yet.
  return { __scaffold: true, systemPrompt, tools, state };
}
