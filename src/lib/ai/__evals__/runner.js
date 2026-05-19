/**
 * Eval fixture runner — shape-only mode.
 *
 * Given a fixture, assemble the prompt + tool registry the way the route
 * handler would for that turn, then assert on:
 *   - state derivation (hasWorkingDraft, hasCampaignContext)
 *   - prompt content (contains / does-not-contain)
 *   - tool registry composition (which tools are available)
 *
 * Does NOT call an LLM. Live-LLM mode is a separate runner gated behind
 * EVAL_LIVE=1 — kept out of the default vitest run so CI doesn't burn money.
 */

import { buildBlotPrompt } from "@/lib/ai/agents/blot/systemPrompt";
import { buildBlotTools } from "@/lib/ai/agents/blot/toolRegistry";
import { computeBlotState } from "@/lib/ai/agents/blot/runBlot";

/**
 * Build the agent's prompt + tool registry from a fixture. Mirrors the slice
 * of route.js that prepares context before calling runBlot.
 */
export function assembleFromFixture(fixture) {
  const { input } = fixture;
  const conversation = input.conversation || { metadata: {} };

  const state = computeBlotState({
    conversation,
    hasCampaignContext: !!input.campaignContext,
  });

  const prompt = buildBlotPrompt({
    workingDraft: state.workingDraft,
    campaignContext: input.campaignContext || "",
    panel: input.panel || null,
    notificationCtx: conversation.metadata?.notification_context || null,
    businessContext: input.businessContext || "",
    knowledgeBlocks: input.knowledgeBlocks || "",
    mentions: input.mentions || null,
  });

  // Tools — pass a minimal ctx; the registry only inspects its presence-shape.
  // Real tool execution lives in runBlot, not the eval runner.
  const ctx = {
    supabase: null,
    userId: "eval-user",
    conversationId: "eval-conv",
    brandKit: input.brandKit || null,
    businessProfile: input.businessProfile || null,
    mode: state.hasWorkingDraft ? "plan" : "converse",
    plan: input.plan || null,
    planId: input.planId || null,
    // Real route handler passes these through; eval fixtures opt-in by including them.
    metaAccessToken: input.metaAccessToken || null,
    pixelId: input.pixelId || null,
    adAccountId: input.adAccountId || null,
  };

  let tools = {};
  try {
    tools = buildBlotTools(ctx, state);
  } catch (err) {
    // Tool factories that require live Supabase/Meta connections may throw.
    // For shape-only checks we only care that the registry composes — log
    // the error name so a fixture can opt in to skip the tools assertion.
    tools = { __compose_error: err.message };
  }

  return { state, prompt, tools, toolNames: Object.keys(tools).filter((k) => k !== "__compose_error") };
}

/**
 * Run shape assertions against an assembled result. Returns { pass, failures }.
 */
export function evaluateAssertions(fixture, assembled) {
  const { assertions = {}, expectedState = {} } = fixture;
  const failures = [];

  for (const [key, expected] of Object.entries(expectedState)) {
    if (assembled.state[key] !== expected) {
      failures.push(`state.${key}: expected ${expected}, got ${assembled.state[key]}`);
    }
  }

  for (const needle of assertions.promptContains || []) {
    if (!assembled.prompt.includes(needle)) {
      failures.push(`prompt missing: "${needle}"`);
    }
  }

  for (const needle of assertions.promptDoesNotContain || []) {
    if (assembled.prompt.includes(needle)) {
      failures.push(`prompt unexpectedly contains: "${needle}"`);
    }
  }

  for (const tool of assertions.toolsAvailable || []) {
    if (!assembled.toolNames.includes(tool)) {
      failures.push(`tool missing from registry: "${tool}" (have: ${assembled.toolNames.join(", ")})`);
    }
  }

  for (const tool of assertions.toolsNotAvailable || []) {
    if (assembled.toolNames.includes(tool)) {
      failures.push(`tool unexpectedly available: "${tool}"`);
    }
  }

  return { pass: failures.length === 0, failures };
}
