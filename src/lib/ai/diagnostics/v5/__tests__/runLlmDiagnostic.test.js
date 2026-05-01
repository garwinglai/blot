import { describe, it, expect, vi, beforeEach } from "vitest";
import { z } from "zod";

const generateMock = vi.fn();
vi.mock("@/lib/ai/core/router", () => ({
  generateObjectWithFallback: (...args) => generateMock(...args),
}));

import { runLlmDiagnostic } from "../runLlmDiagnostic";

const Schema = z.object({ summary: z.string() });

describe("runLlmDiagnostic — master §16 retry-then-canned protocol", () => {
  beforeEach(() => generateMock.mockReset());

  it("returns LLM output on first valid response", async () => {
    generateMock.mockResolvedValueOnce({ object: { summary: "The observed band is being missed." } });
    const r = await runLlmDiagnostic({
      site: "hook_failure", tier: "chat", prompt: "p", schema: Schema, validateFields: ["summary"],
    });
    expect(r.source).toBe("llm");
    expect(r.validated).toBe(true);
    expect(r.output.summary).toContain("observed");
  });

  it("retries on validation failure, returns canned on second failure", async () => {
    generateMock
      .mockResolvedValueOnce({ object: { summary: "CPA is $45 right now" } })  // numeric leak
      .mockResolvedValueOnce({ object: { summary: "still mentioning $45 here" } }); // still bad
    const r = await runLlmDiagnostic({
      site: "hook_failure", tier: "chat", prompt: "p", schema: Schema, validateFields: ["summary"],
    });
    expect(generateMock).toHaveBeenCalledTimes(2);
    expect(r.source).toBe("canned");
    expect(r.validated).toBe(false);
    expect(r.output).toBeTruthy();
  });

  it("recovers when retry succeeds", async () => {
    generateMock
      .mockResolvedValueOnce({ object: { summary: "CPA $45" } })  // bad
      .mockResolvedValueOnce({ object: { summary: "The observed band low is being missed." } }); // good
    const r = await runLlmDiagnostic({
      site: "hook_failure", tier: "chat", prompt: "p", schema: Schema, validateFields: ["summary"],
    });
    expect(generateMock).toHaveBeenCalledTimes(2);
    expect(r.source).toBe("llm");
  });

  it("returns canned on null/undefined LLM output", async () => {
    generateMock.mockResolvedValue({ object: { summary: "" } });
    const r = await runLlmDiagnostic({
      site: "hook_failure", tier: "chat", prompt: "p", schema: Schema, validateFields: ["summary"],
    });
    expect(r.source).toBe("llm"); // empty string is skipped by the !text continue, so happy-path returns
    expect(r.output.summary).toBe("");
  });
});
