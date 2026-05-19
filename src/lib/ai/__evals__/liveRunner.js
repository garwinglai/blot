/**
 * Live-LLM eval runner — Phase 1 Day 5 gate.
 *
 * Calls Claude with the same assembled prompt + tool registry the shape-only
 * runner builds, then asserts on tool intent and response text. Opt-in via
 * EVAL_LIVE=1 so default CI stays free.
 *
 * USAGE:
 *   EVAL_LIVE=1 npx vitest run src/lib/ai/__evals__/liveRunner.test.js
 *   EVAL_LIVE=1 EVAL_MODEL=sonnet npx vitest run src/lib/ai/__evals__/liveRunner.test.js
 *   EVAL_LIVE=1 EVAL_FIXTURE=01-plan-intent npx vitest run src/lib/ai/__evals__/liveRunner.test.js
 *
 * MODELS:
 *   - haiku  (default) — claude-haiku-4-5-20251001. Fast + cheap. Use for iteration.
 *   - sonnet           — claude-sonnet-4-6. Use for the final validation pass.
 *
 * ASSERTIONS (each fixture's `live` block):
 *   - expected_tool_calls          — every name in this list must appear in some step (loose order, subset check)
 *   - expected_tool_calls_any_of   — at least ONE of these tools must appear (use when multiple correct answers)
 *   - forbidden_tool_calls         — none of these names may appear in any step
 *   - no_tool_calls_strict         — when true, the model must emit zero tool calls
 *   - response_assertions.contains_any — final text must contain at least one of these substrings (case-sensitive)
 *   - response_assertions.not_contains — final text must NOT contain any of these substrings
 *
 * IMPLEMENTATION NOTES:
 *   - Tool execute fns are stubbed so the model gets a benign response and can continue
 *     reasoning. We don't care about the side effects — only what the model intended to do.
 *   - `result.toolCalls` only carries the LAST step's calls. To gather them across
 *     a multi-step run, walk `result.steps[*].toolCalls`.
 *   - `stopWhen: stepCountIs(4)` lets the model call a tool, see the stub result, and
 *     either continue or wrap up with text. 4 steps is enough headroom without blowing the budget.
 *
 * ─── FINAL RESULTS (Phase 1 Day 5 gate) ─────────────────────────────────────
 *
 * Last run: 2026-05-18
 * Models:   haiku  (claude-haiku-4-5-20251001)  — iteration
 *           sonnet (claude-sonnet-4-6)          — final validation
 * Result:   19/19 fixtures green on haiku, 19/19 green on sonnet
 *           (20/20 vitest tests counting the "loads fixtures" sanity check)
 *
 * Iteration log (4 rounds, ~$3 total spend, well under the $10-20 budget):
 *
 *   Round 1 — 11/19 green on haiku. Failures clustered on three patterns:
 *     (a) intake paraphrase: model recapped "Next required: X" in chat instead
 *         of calling request_intake_card (fixtures 15, 18).
 *     (b) cancel-on-vibe: model dropped the plan with "No problem" when user
 *         said "never mind" / "let's plan something else" (fixtures 11, 17).
 *     (c) notification hedge: model wrote chat reasoning instead of calling
 *         scale_budget despite ACTION REQUIRED (fixture 13).
 *     Also: a few of my own response_assertions (contains_any) were too tight
 *     for behaviorally-correct gather turns (fixtures 01, 02, 16).
 *
 *   Round 2 — added Rules-while-plan-active section to renderActivePlanBlock
 *     (cancel-protection, intake imperative, mid-flow revision rule); tightened
 *     [NOTIFICATION] ACTION REQUIRED wording to "call tool BEFORE chat";
 *     loosened the overly-strict text asserts. 16/19 green.
 *
 *   Round 3 — promoted the "Next required → call request_intake_card with
 *     card_name=X" line directly under the checklist (instead of buried in
 *     rules), with the exact card_name spelled out. Enriched fixture 13's
 *     campaignContext to include current_daily_budget_cents (scale_budget's
 *     input schema requires it; model was correctly blocked without it).
 *     17/19 green.
 *
 *   Round 4 — dropped contains_any on intake-card fixtures (15, 18) since
 *     surfacing the card IS the response and text can legitimately be empty.
 *     Broadened fixture 17's contains_any to cover sonnet's wider phrasing
 *     range for save-or-replace ("discard", "Spring Sale", "Keep"). 19/19 on
 *     haiku and sonnet.
 *
 * Code changes that landed (all in the unified blot agent scope — no
 * production strategist/analyst/converse paths touched):
 *   - src/lib/ai/agents/blot/contextBlocks/activePlan.js
 *       * Inline "→ Call request_intake_card with card_name=X" directive
 *         directly under the checklist (kills intake paraphrase).
 *       * Numbered "Rules while this plan is active" section covering
 *         mid-flow revision, cancel-on-vibe, and propose gating.
 *   - src/lib/ai/agents/blot/contextBlocks/notification.js
 *       * Tightened ACTION REQUIRED to explicit "call the tool BEFORE writing
 *         any chat response" instead of the looser "IMMEDIATELY".
 *
 * Caveats / known-tolerated noise:
 *   - Haiku occasionally emits a brief preamble before tool calls. Acceptable.
 *   - generateText runs with no providerOptions here (no extended thinking)
 *     so cost stays low. Production path uses streamText with thinking enabled
 *     via streamTextWithFallback; voice quality may differ slightly in prod.
 *   - These evals exercise prompt + tool selection only. They do NOT cover the
 *     SSE streaming protocol or the multi-step tool loop the route handler runs.
 *     For end-to-end streaming coverage, see runBlot.stream.test.js.
 *
 * CI policy: this file's vitest suite is opt-in via EVAL_LIVE=1. Default
 * `npm test` skips it entirely, so PRs don't burn Anthropic budget on
 * every run. Run manually before shipping prompt or tool-registry changes.
 *
 * ──────────────────────────────────────────────────────────────────────────
 */

import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateText, stepCountIs } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import { assembleFromFixture } from "./runner";

// Load .env.local explicitly — vitest does not auto-load Next.js env files,
// and the project keeps its keys there.
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, "../../../../.env.local");
dotenv.config({ path: envPath });

const MODEL_KEYS = {
  haiku: "claude-haiku-4-5-20251001",
  sonnet: "claude-sonnet-4-6",
};

export function isLiveEvalEnabled() {
  return process.env.EVAL_LIVE === "1";
}

export function resolveEvalModel(opts = {}) {
  const requested = opts.model || process.env.EVAL_MODEL || "haiku";
  const id = MODEL_KEYS[requested] || MODEL_KEYS.haiku;
  return { name: requested, id };
}

/**
 * Replace every tool's execute() with a stub that records the call and returns
 * a benign JSON response so the model can continue. We only assert on what the
 * model TRIED to call, not on side effects.
 */
function stubTools(tools) {
  const calls = [];
  const stubbed = {};
  for (const [name, t] of Object.entries(tools)) {
    if (!t || typeof t !== "object") continue;
    if (name === "__compose_error") continue;
    stubbed[name] = {
      ...t,
      execute: async (input) => {
        calls.push({ toolName: name, input });
        // Generic OK so the model believes the tool ran. Specific tools (e.g.
        // request_intake_card, extract_budget_intent) read structured fields
        // from real responses — we hand back ok:true to avoid the model
        // re-invoking the same tool in a loop.
        return JSON.stringify({ __eval_stub: true, ok: true });
      },
    };
  }
  return { stubbed, calls };
}

/**
 * Run a single fixture against the real LLM.
 *
 * @param {Object} fixture
 * @param {{ model?: "haiku"|"sonnet" }} [opts]
 * @returns {Promise<{ result: any, calls: Array<{toolName: string, input: any}>, toolNames: string[], text: string, assembled: any }>}
 */
export async function runFixtureLive(fixture, opts = {}) {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error(
      "[liveRunner] ANTHROPIC_API_KEY missing. Set it in .env.local or shell env before running live evals."
    );
  }

  const assembled = assembleFromFixture(fixture);
  const { stubbed, calls } = stubTools(assembled.tools || {});
  const { id: modelId } = resolveEvalModel(opts);

  const result = await generateText({
    model: anthropic(modelId),
    system: assembled.prompt,
    prompt: fixture.input.message,
    tools: stubbed,
    stopWhen: stepCountIs(4),
  });

  // r.toolCalls only covers the last step. Collect across all steps so a
  // tool called before a final text reply is still observable.
  const toolNamesAcrossSteps = (result.steps || [])
    .flatMap((s) => s.toolCalls || [])
    .map((c) => c.toolName);

  return {
    result,
    calls,
    toolNames: toolNamesAcrossSteps,
    text: result.text || "",
    assembled,
  };
}

/**
 * Evaluate a single fixture's `live` block against a live-run result.
 *
 * @param {Object} fixture
 * @param {{ toolNames: string[], text: string }} runOut
 * @returns {{ pass: boolean, failures: string[] }}
 */
export function evaluateLiveAssertions(fixture, runOut) {
  const live = fixture.live || {};
  const failures = [];
  const toolNames = runOut.toolNames || [];
  const text = runOut.text || "";

  if (Array.isArray(live.expected_tool_calls)) {
    for (const name of live.expected_tool_calls) {
      if (!toolNames.includes(name)) {
        failures.push(
          `expected tool call missing: "${name}" (saw: ${toolNames.join(", ") || "none"})`
        );
      }
    }
  }

  if (Array.isArray(live.expected_tool_calls_any_of) && live.expected_tool_calls_any_of.length > 0) {
    const hit = live.expected_tool_calls_any_of.some((n) => toolNames.includes(n));
    if (!hit) {
      failures.push(
        `none of expected_tool_calls_any_of [${live.expected_tool_calls_any_of.join(", ")}] fired (saw: ${toolNames.join(", ") || "none"})`
      );
    }
  }

  if (Array.isArray(live.forbidden_tool_calls)) {
    for (const name of live.forbidden_tool_calls) {
      if (toolNames.includes(name)) {
        failures.push(`forbidden tool was called: "${name}"`);
      }
    }
  }

  if (live.no_tool_calls_strict === true && toolNames.length > 0) {
    failures.push(`expected zero tool calls (no_tool_calls_strict), got: ${toolNames.join(", ")}`);
  }

  const ra = live.response_assertions || {};
  if (Array.isArray(ra.contains_any) && ra.contains_any.length > 0) {
    const hit = ra.contains_any.some((n) => text.includes(n));
    if (!hit) {
      failures.push(
        `response missing all of contains_any [${ra.contains_any.map((s) => JSON.stringify(s)).join(", ")}]. Text was: ${JSON.stringify(text.slice(0, 200))}`
      );
    }
  }
  if (Array.isArray(ra.not_contains)) {
    for (const needle of ra.not_contains) {
      if (text.includes(needle)) {
        failures.push(`response unexpectedly contains: ${JSON.stringify(needle)}`);
      }
    }
  }

  return { pass: failures.length === 0, failures };
}
