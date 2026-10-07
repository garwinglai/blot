import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * A schema miss is a whole generation the provider bills for. The router moves on to the next
 * model, and the failed attempt's usage (which the AI SDK puts on the error) must be metered
 * too, or every fallback is undercharged by the attempt that failed.
 */

const generateObject = vi.fn();
vi.mock("ai", () => ({ generateObject: (...a) => generateObject(...a), generateText: vi.fn(), streamText: vi.fn() }));
const recordLLMUsage = vi.fn(async () => {});
vi.mock("@/lib/billing/credits", () => ({ recordLLMUsage: (a) => recordLLMUsage(a) }));

import { generateObjectWithFallback } from "../router";

const meter = { userId: "u1", supabase: {}, action: "analysis" };
const schemaMiss = (usage) => Object.assign(new Error("No object generated: response did not match schema."), {
  name: "AI_NoObjectGeneratedError", usage,
});

beforeEach(() => { generateObject.mockReset(); recordLLMUsage.mockClear(); });

describe("generateObjectWithFallback metering", () => {
  it("meters the attempt the schema refused, then the one that won", async () => {
    generateObject
      .mockRejectedValueOnce(schemaMiss({ inputTokens: 5000, outputTokens: 900 }))
      .mockResolvedValueOnce({ object: { ok: true }, usage: { inputTokens: 5000, outputTokens: 700 } });
    await generateObjectWithFallback("analysis", { schema: {}, prompt: "x", meter });
    expect(recordLLMUsage).toHaveBeenCalledTimes(2);
    expect(recordLLMUsage.mock.calls[0][0]).toMatchObject({ model: "claude-opus", usage: { outputTokens: 900 } });
    expect(recordLLMUsage.mock.calls[1][0]).toMatchObject({ model: "claude-sonnet", usage: { outputTokens: 700 } });
  });

  it("still meters every refused attempt when the whole chain fails", async () => {
    generateObject.mockRejectedValue(schemaMiss({ inputTokens: 10, outputTokens: 10 }));
    await expect(generateObjectWithFallback("analysis", { schema: {}, prompt: "x", meter })).rejects.toThrow();
    expect(recordLLMUsage).toHaveBeenCalledTimes(2);
  });

  it("a miss with no usage on it records nothing (nothing to bill)", async () => {
    generateObject.mockRejectedValueOnce(schemaMiss(undefined)).mockResolvedValueOnce({ object: {}, usage: {} });
    await generateObjectWithFallback("analysis", { schema: {}, prompt: "x", meter });
    expect(recordLLMUsage).toHaveBeenCalledTimes(1);
  });
});
