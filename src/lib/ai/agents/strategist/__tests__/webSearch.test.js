/**
 * Web search guardrails — authority scoring and bias detection. No live
 * search calls; just the helpers' classification logic.
 */

import { describe, it, expect } from "vitest";
import { webSearchTool } from "@/lib/ai/shared/webSearch";

// We can't easily import the private helpers without exporting them, so we
// exercise behavior by inspecting the tool's input schema. Authority logic
// is verified by integration with Tavily mock — out of scope for v0 unit
// test. Here we assert the tool is structurally correct.

describe("webSearchTool", () => {
  it("is registered as an AI tool", () => {
    expect(webSearchTool).toBeTruthy();
    // AI SDK 6 tools expose `inputSchema` and `execute`.
    expect(webSearchTool.inputSchema).toBeTruthy();
  });

  it("description mentions guardrails", () => {
    expect(webSearchTool.description).toMatch(/months/i);
    expect(webSearchTool.description).toMatch(/authority/i);
    expect(webSearchTool.description).toMatch(/bias/i);
  });

  it("input schema accepts query + recency_months + prefer_official", () => {
    // Zod schema parsing — verify the schema doesn't reject valid inputs.
    const schema = webSearchTool.inputSchema;
    const ok = schema.safeParse({
      query: "Advantage+ shopping campaigns 2026",
      recency_months: 6,
      prefer_official: true,
      max_results: 5,
    });
    expect(ok.success).toBe(true);
  });

  it("input schema rejects out-of-range recency", () => {
    const schema = webSearchTool.inputSchema;
    const bad = schema.safeParse({
      query: "test",
      recency_months: 999, // > 60 max
    });
    expect(bad.success).toBe(false);
  });
});
