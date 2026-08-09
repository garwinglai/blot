/**
 * Regression tests for what a chat turn actually BILLS.
 *
 * The bug: chatStreamUnified read `result.usage`, which the AI SDK documents as
 * "the token usage of the LAST STEP". This turn runs `stopWhen: stepCountIs(12)`
 * and a planning turn routinely uses six or more — every consult_* tool is a full
 * model round-trip that re-sends the whole prompt. So we were charging for one
 * step of a six-step turn and eating the other five, silently: the number looked
 * completely plausible, nothing errored, and the only symptom was margin.
 *
 * `totalUsage` is the sum across all steps. These tests pin that, pin the
 * fallback for a shape that has no totalUsage, and pin the other thing the turn
 * reports: which model actually served it.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const mockStreamText = vi.fn();
vi.mock("@/lib/ai/core", () => ({
  streamTextWithFallback: (...args) => mockStreamText(...args),
}));

import { chatStreamUnified } from "../chatStreamUnified";

const LAST_STEP = { inputTokens: 100, outputTokens: 10, totalTokens: 110 };
const ALL_STEPS = { inputTokens: 6000, outputTokens: 600, totalTokens: 6600 };

function makeResult(parts, { usage = LAST_STEP, totalUsage = ALL_STEPS, activeModelKey = "claude-sonnet" } = {}) {
  return {
    result: {
      fullStream: (async function* () {
        for (const p of parts) yield p;
      })(),
      usage: Promise.resolve(usage),
      // `null` (not undefined) is the "provider reports no total" sentinel —
      // undefined would just re-trigger the default parameter above.
      ...(totalUsage !== null && { totalUsage: Promise.resolve(totalUsage) }),
      activeModelKey,
    },
  };
}

async function run(parts, opts = {}, streamOpts = {}) {
  mockStreamText
    .mockImplementationOnce(() => makeResult(parts, opts))
    .mockImplementation(() => makeResult([{ type: "text-delta", text: "ok" }], opts));

  const chunks = [];
  for await (const c of chatStreamUnified({
    message: "How should I spend $50 a day?",
    history: [],
    systemPrompt: "sys",
    tools: { consult_budget_assessment: {} },
    mode: "plan",
    ...streamOpts,
  })) {
    chunks.push(c);
  }
  return chunks.find((c) => c.done);
}

const STEP_USAGE = { inputTokens: 2000, outputTokens: 200, totalTokens: 2200 };

// A turn that ran several steps: two tool round-trips, then the reply.
const MULTI_STEP = [
  { type: "start-step" },
  { type: "text-delta", text: "Let me check." },
  { type: "finish-step", usage: STEP_USAGE },
  { type: "start-step" },
  { type: "finish-step", usage: STEP_USAGE },
  { type: "start-step" },
  { type: "text-delta", text: " Here is the answer, at some reasonable length." },
  { type: "finish-step", usage: STEP_USAGE },
];

beforeEach(() => {
  mockStreamText.mockReset();
});

describe("chat turn billing", () => {
  it("bills the WHOLE turn, not just its last step", async () => {
    const done = await run(MULTI_STEP);
    expect(done.tokens.inputTokens).toBe(ALL_STEPS.inputTokens);
    expect(done.tokens.outputTokens).toBe(ALL_STEPS.outputTokens);
  });

  it("never bills the last step alone when a total is available", async () => {
    const done = await run(MULTI_STEP);
    expect(done.tokens.inputTokens).not.toBe(LAST_STEP.inputTokens);
  });

  it("falls back to last-step usage when the provider reports no total", async () => {
    // Undercounts a multi-step turn, but billing nothing at all is worse.
    const done = await run(MULTI_STEP, { totalUsage: null });
    expect(done.tokens.inputTokens).toBe(LAST_STEP.inputTokens);
  });

  it("reports the model that SERVED the turn, so a chain fallback is priced right", async () => {
    // The router walks its chain on a 529 without telling the caller. Billing the
    // requested model prices an Opus-to-Sonnet fallback at Opus rates.
    const done = await run(MULTI_STEP, { activeModelKey: "claude-haiku" });
    expect(done.servedByModel).toBe("claude-haiku");
  });
});
