/**
 * Regression test for the tool-result classifier in chatStreamUnified.
 *
 * A tool result carrying `say_to_user` is a CONVERSATIONAL BOUNCE the LLM
 * narrates itself (e.g. propose_plan_document → budget_not_confirmed asks the
 * user to confirm a budget before building). It must NOT surface as a red
 * "Couldn't complete" tool_error card next to the LLM's own reply. A real
 * failure (no say_to_user — auth/Meta-API/articulation errors the LLM can't
 * narrate) still becomes a tool_error.
 *
 * Bug: a bare "Generate a campaign plan for X" with no budget discussed
 * returned { error: "budget_not_confirmed", say_to_user: ... }. The LLM asked
 * the budget question correctly, but the frontend ALSO rendered the raw error
 * as a failure card — the turn read as broken when it worked.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const mockStreamText = vi.fn();
vi.mock("@/lib/ai/core", () => ({
  streamTextWithFallback: (...args) => mockStreamText(...args),
}));

import { chatStreamUnified } from "../chatStreamUnified";

/** Build a fake AI SDK result whose fullStream yields the given parts. */
function makeResult(parts) {
  return {
    result: {
      fullStream: (async function* () {
        for (const p of parts) yield p;
      })(),
      usage: Promise.resolve({ promptTokens: 10, completionTokens: 10 }),
    },
  };
}

/** Drive chatStreamUnified to completion and collect every yielded chunk. */
async function collect(parts) {
  // First call = primary stream. Any later call (multi-step / no-output
  // fallback) yields a benign text-only stream so the generator finishes.
  mockStreamText
    .mockImplementationOnce(() => makeResult(parts))
    .mockImplementation(() => makeResult([{ type: "text-delta", text: "ok" }]));

  const chunks = [];
  for await (const c of chatStreamUnified({
    message: "Generate a campaign plan for Ellie Pad",
    history: [],
    systemPrompt: "sys",
    tools: { propose_plan_document: {} },
    mode: "plan",
  })) {
    chunks.push(c);
  }
  return chunks;
}

const toolCall = {
  type: "tool-call",
  toolName: "propose_plan_document",
  toolCallId: "call-1",
  args: {},
};

// Non-empty narration so the multi-step fallback doesn't fire (keeps the test
// focused on the classifier, not the fallback path).
const narration = {
  type: "text-delta",
  text: "What feels right. $548/day, $751/day, or a different number you have in mind?",
};

beforeEach(() => {
  mockStreamText.mockReset();
});

describe("chatStreamUnified tool-result classification", () => {
  it("does NOT emit tool_error for a soft bounce (error + say_to_user)", async () => {
    const chunks = await collect([
      toolCall,
      {
        type: "tool-result",
        toolName: "propose_plan_document",
        toolCallId: "call-1",
        output: JSON.stringify({
          error: "budget_not_confirmed",
          say_to_user: "Before I build, I need a budget from you.",
        }),
      },
      narration,
    ]);

    expect(chunks.some((c) => c.tool_error)).toBe(false);
  });

  it("emits tool_error for a hard error (no say_to_user)", async () => {
    const chunks = await collect([
      toolCall,
      {
        type: "tool-result",
        toolName: "propose_plan_document",
        toolCallId: "call-1",
        output: JSON.stringify({ error: "Meta API 500" }),
      },
      narration,
    ]);

    const toolError = chunks.find((c) => c.tool_error)?.tool_error;
    expect(toolError).toBeTruthy();
    expect(toolError.error).toBe("Meta API 500");
  });

  it("names the rewrite after a call whose input failed its schema, so the status line never goes blank", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const chunks = await collect([
      { type: "tool-call", toolName: "propose_strategy", toolCallId: "call-1", args: {} },
      { type: "tool-error", toolName: "propose_strategy", toolCallId: "call-1", error: new Error("Invalid input for tool propose_strategy") },
      narration,
    ]);
    const at = chunks.findIndex((c) => c.tool_error);
    expect(at).toBeGreaterThan(-1);
    expect(chunks[at + 1]).toEqual({ thinking: "Fixing what the numbers check caught..." });
  });
});
