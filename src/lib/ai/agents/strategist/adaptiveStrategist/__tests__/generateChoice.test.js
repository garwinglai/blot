import { describe, it, expect, vi, beforeEach } from "vitest";

// Mock the router so no real model is called.
vi.mock("@/lib/ai/core/router", () => ({
  generateObjectWithFallback: vi.fn(),
}));

import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { generateChoice } from "../generateChoice";
import { StrategyChoiceSchema } from "../choiceSchema";

const CTX = {
  manifest: { product_economics: "present" },
  menu: { objectives: ["OUTCOME_SALES"], events_by_objective: { OUTCOME_SALES: ["PURCHASE"] } },
  numbers: { valuePerConversionCents: 4500, marginPercent: 55, breakEvenCpaCents: 2475, breakEvenRoas: 1.8, targetCpaCents: 1732 },
  contextSnapshot: { business: { name: "Acme Candles" } },
};

const CHOICE = {
  objective: "OUTCOME_SALES", conversion_event: "PURCHASE",
  structure_approach: "prospecting_only", audience_approach: "broad_advantage_plus",
  bet: "Lead with comfort.", angle_directions: [{ name: "Comfort", hypothesis: "All-day comfort." }],
  restraint_reasons: [],
};

beforeEach(() => vi.clearAllMocks());

describe("generateChoice", () => {
  it("calls the router with StrategyChoiceSchema + a brief-grounded prompt, returns the object", async () => {
    generateObjectWithFallback.mockResolvedValue({ object: CHOICE });
    const out = await generateChoice(CTX);

    expect(generateObjectWithFallback).toHaveBeenCalledTimes(1);
    const [tier, opts] = generateObjectWithFallback.mock.calls[0];
    expect(tier).toBe("chat");
    expect(opts.schema).toBe(StrategyChoiceSchema);
    expect(typeof opts.prompt).toBe("string");
    expect(opts.prompt).toContain("Acme Candles"); // grounded brief reached the model
    expect(out).toEqual(CHOICE);
  });

  it("returns null (no throw) when the router throws", async () => {
    generateObjectWithFallback.mockRejectedValue(new Error("model down"));
    expect(await generateChoice(CTX)).toBeNull();
  });

  it("returns null when the router yields no object", async () => {
    generateObjectWithFallback.mockResolvedValue({});
    expect(await generateChoice(CTX)).toBeNull();
  });
});
