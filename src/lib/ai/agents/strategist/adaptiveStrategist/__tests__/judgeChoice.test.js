import { describe, it, expect, vi } from "vitest";
import { judgeChoice, verdictPasses } from "../judgeChoice";

const CHOICE = {
  objective: "OUTCOME_SALES",
  conversion_event: "PURCHASE",
  structure_approach: "prospecting_plus_retention",
  audience_approach: "broad_advantage_plus",
  bet: "Lean on the 60-hour clean burn as the hero claim for ambiance-driven buyers.",
  angle_directions: [
    { name: "Clean burn", hypothesis: "Soy + 60h burn beats paraffin dupes for this audience." },
  ],
  restraint_reasons: [
    { not_doing: "discount-led creative", reason: "brand avoids 'cheap'/'discount' language." },
  ],
};

const CONTEXT = {
  business: {
    name: "Lumen Candles",
    industry: "home_fragrance",
    brand_kit: {
      voice: "warm, minimal, sensory",
      value_props: ["clean soy burn", "60-hour burn time"],
      target_audience: "women 28-45",
    },
    products: [{ name: "Blackthorn Candle", price_cents: 4500 }],
  },
};

describe("judgeChoice", () => {
  it("returns null without calling the model when choice is missing", async () => {
    const generate = vi.fn();
    const verdict = await judgeChoice({ contextSnapshot: CONTEXT, choice: null, generate });
    expect(verdict).toBeNull();
    expect(generate).not.toHaveBeenCalled();
  });

  it("passes the rendered brief + choice to the judge and returns its object", async () => {
    const verdictObj = {
      specificity_score: 8,
      specificity_reason: "names the actual product + clean-burn value prop",
      grounding_score: 9,
      grounding_reason: "every claim traces to the brief",
      ungrounded_claims: [],
      is_generic_slop: false,
      objective_fit: true,
    };
    const generate = vi.fn().mockResolvedValue({ object: verdictObj });

    const verdict = await judgeChoice({ contextSnapshot: CONTEXT, choice: CHOICE, generate });

    expect(verdict).toEqual(verdictObj);
    expect(generate).toHaveBeenCalledTimes(1);
    const [task, opts] = generate.mock.calls[0];
    expect(task).toBe("chat");
    // The prompt must carry both the business identity and the strategist's bet
    // so the judge can actually assess specificity.
    expect(opts.prompt).toContain("Lumen Candles");
    expect(opts.prompt).toContain("60-hour clean burn");
    expect(opts.prompt).toContain("OUTCOME_SALES");
    expect(opts.schema).toBeTruthy();
  });

  it("returns null (does not throw) when the judge call fails", async () => {
    const generate = vi.fn().mockRejectedValue(new Error("rate limited"));
    const verdict = await judgeChoice({ contextSnapshot: CONTEXT, choice: CHOICE, generate });
    expect(verdict).toBeNull();
  });

  it("verdictPasses treats a judge failure (null) as a fail, never a pass", () => {
    expect(verdictPasses(null)).toBe(false);
    expect(verdictPasses(undefined)).toBe(false);
  });
});
