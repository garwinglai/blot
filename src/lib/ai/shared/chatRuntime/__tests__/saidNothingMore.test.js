import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/ai/core/router", () => ({ streamTextWithFallback: vi.fn() }));
const { saidNothingMore } = await import("../chatStreamUnified");

describe("saidNothingMore", () => {
  it("ends the turn on a recorded step whose message is assembled", () => {
    expect(saidNothingMore([JSON.stringify({ recorded: true, say_nothing_more: true })])).toBe(true);
    expect(saidNothingMore([{ recorded: true, say_nothing_more: true }])).toBe(true);
  });

  it("keeps going on a refusal, an ordinary result, or text that is not JSON", () => {
    expect(saidNothingMore([JSON.stringify({ recorded: false, say_nothing_more: true })])).toBe(false);
    expect(saidNothingMore([JSON.stringify({ recorded: false, fix_these: ["x"] })])).toBe(false);
    expect(saidNothingMore([JSON.stringify({ recorded: true, next: "Put the concepts up" })])).toBe(false);
    expect(saidNothingMore(["not json"])).toBe(false);
    expect(saidNothingMore([])).toBe(false);
  });
});

const { forcedTool } = await import("../chatStreamUnified");

describe("forcedTool", () => {
  const tools = { propose_strategy: {}, build_campaign: {} };
  const thenCall = { after: "propose_strategy", call: "build_campaign" };
  const step = (...results) => ({ toolResults: results });

  it("forces the step's own tool first, then the build once the strategy records", () => {
    expect(forcedTool({ stepNumber: 0, mustCall: "propose_strategy", thenCall, tools })).toBe("propose_strategy");
    expect(forcedTool({ stepNumber: 1, lastStep: step({ toolName: "propose_strategy", output: JSON.stringify({ recorded: true }) }), thenCall, tools })).toBe("build_campaign");
  });

  it("leaves the step free after a refusal, after the build, or with no build tool", () => {
    expect(forcedTool({ stepNumber: 1, lastStep: step({ toolName: "propose_strategy", output: JSON.stringify({ recorded: false, fix_these: ["x"] }) }), thenCall, tools })).toBe(null);
    expect(forcedTool({ stepNumber: 2, lastStep: step({ toolName: "build_campaign", output: "{}" }), thenCall, tools })).toBe(null);
    expect(forcedTool({ stepNumber: 1, lastStep: step({ toolName: "propose_strategy", output: JSON.stringify({ recorded: true }) }), thenCall, tools: { propose_strategy: {} } })).toBe(null);
    expect(forcedTool({ stepNumber: 1, lastStep: step(), tools })).toBe(null);
  });
});
