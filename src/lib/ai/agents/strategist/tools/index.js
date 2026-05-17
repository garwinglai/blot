/**
 * Strategist tool registry. Composes math + drill-down + conversation tools,
 * pulls in existing emit tools (propose_plan_document, propose_plan_edit,
 * web_search) and the consult* drill-downs. Tool-only number policy is
 * enforced by the system prompt + the Zod boundary at emit.
 *
 * Tools intentionally span multiple registries:
 *  - Math/drill-down/conversation: defined here in /tools/
 *  - Emit + existing drill-downs: reused from /lib/ai/tools/
 *
 * The runtime context (`ctx`) holds: { supabase, userId, conversationId,
 * brandKit, businessProfile, workingDraft, emitSSE, plan, planId, ... }.
 * Each tool factory binds the slice it needs.
 */

import { createMathTools } from "./mathTools";
import { createDrilldownTools } from "./drilldownTools";
import { createConversationTools } from "./conversationTools";

import { createProposePlanDocumentTool } from "@/lib/ai/tools/proposePlanDocument";
import { createProposePlanEditTool } from "@/lib/ai/shared/proposePlanEdit";
import { createConsultBrandContextTool } from "@/lib/ai/agents/converse/tools/consultBrandContext";
import { webSearchTool } from "@/lib/ai/shared/webSearch";

/**
 * Build the full tool set for the strategist agent.
 *
 * @param {object} ctx - shared context for all tool factories
 * @param {"plan"|"analyze"|"converse"} ctx.mode
 * @returns {Record<string, import("ai").Tool>}
 */
export function buildStrategistTools(ctx) {
  const math = createMathTools(ctx);
  const drilldowns = createDrilldownTools(ctx);
  const conversation = createConversationTools(ctx);

  // Existing drill-down — only consult_brand_context, since the others overlap
  // with the strategist's own drill-down tools (get_top_products covers
  // catalog; we don't need a separate budget assessment tool because the
  // strategist composes that from compute_break_even + project_profitability).
  // Reducing overlap reduces model confusion about which tool to pick.
  const consult = {
    consult_brand_context: createConsultBrandContextTool(ctx),
  };

  // Emit tools — gated by mode. propose_plan_document is the "create new
  // plan" boundary (Zod-validated); propose_plan_edit registers when a plan
  // is in side-panel context, regardless of mode (matches existing behavior).
  const planEdit = (ctx.plan && ctx.planId)
    ? { propose_plan_edit: createProposePlanEditTool(ctx) }
    : {};

  const emit = ctx.mode === "plan"
    ? { propose_plan_document: createProposePlanDocumentTool(ctx), ...planEdit }
    : { ...planEdit };

  // Web search with v0 guardrails. Phase 9 will extend webSearchTool with
  // recency + authority + bias scoring; for now we register the existing tool.
  const search = { web_search: webSearchTool };

  return {
    ...math,
    ...drilldowns,
    ...conversation,
    ...consult,
    ...emit,
    ...search,
  };
}

/**
 * Restricted tool set for the multi-step fallback. Drops every data-fetch
 * tool so the agent can't loop on "call another tool, end stream, 0 chars."
 * Only emit + conversation tools remain — the agent must either produce a
 * useful end state (plan / panel / question) or write a real text response.
 */
export function buildStrategistFallbackTools(ctx) {
  const conversation = createConversationTools(ctx);
  const planEdit = (ctx.plan && ctx.planId)
    ? { propose_plan_edit: createProposePlanEditTool(ctx) }
    : {};
  const emit = ctx.mode === "plan"
    ? { propose_plan_document: createProposePlanDocumentTool(ctx), ...planEdit }
    : { ...planEdit };
  return { ...conversation, ...emit };
}
