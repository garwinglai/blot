import { describe, it, expect, vi } from "vitest";
import { projectExpectedResultCost, normalizeFunnelToResearch } from "../projectExpectedResultCost";

// buildPriorKnowledge-shaped priors: two settled same-objective lead campaigns
// with a tight, cheap cost-per-result band.
const HISTORY = {
  campaign_count: 2,
  objective_matched: true,
  last_run_date: "2026-07-01T00:00:00Z",
  economics: { cpa_cents: { low: 773, mid: 775, high: 777 }, roas: null },
  in_flight: [],
};

const RESEARCH = { low: 9000, mid: 11300, high: 14000, confidence: "moderate", source: "WordStream (2024)" };

const gen = (object) => vi.fn(async () => ({ object }));

describe("projectExpectedResultCost", () => {
  it("returns null when there is neither history nor research", async () => {
    const generate = gen(null);
    const out = await projectExpectedResultCost({ resultNoun: "lead", generate });
    expect(out).toBeNull();
    expect(generate).not.toHaveBeenCalled();
  });

  it("passes category research through unchanged when there's no history — no LLM turn spent", async () => {
    const generate = gen(null);
    const out = await projectExpectedResultCost({ resultNoun: "lead", research: RESEARCH, generate });
    expect(generate).not.toHaveBeenCalled();
    expect(out).toMatchObject({ cents: 11300, confidence: "moderate", weighted_toward: "category_research" });
  });

  it("un-gates the weighing: with history + research the model reasons to a central estimate", async () => {
    const generate = gen({
      reasoning: "Two recent clean lead campaigns at ~$7.75 beat a category guess that never saw this product.",
      expected_cost_per_result_cents: 800,
      confidence: "high",
      weighted_toward: "own_history",
    });
    const out = await projectExpectedResultCost({
      resultNoun: "lead",
      priorKnowledge: HISTORY,
      research: RESEARCH,
      breakEvenCpaCents: 5000,
      productName: "Ellie Pad",
      generate,
    });
    expect(generate).toHaveBeenCalledOnce();
    // Prompt carries BOTH evidence blocks + the motivation.
    const prompt = generate.mock.calls[0][1].prompt;
    expect(prompt).toContain("<your_past_campaigns>");
    expect(prompt).toContain("<category_research>");
    expect(prompt).toContain("$7.75"); // its own typical cost
    expect(out.cents).toBe(800);
    expect(out.confidence).toBe("high");
    expect(out.source).toContain("Ellie Pad");
  });

  it("clamps a hallucinated estimate to the plausible band the evidence spans", async () => {
    const generate = gen({
      reasoning: "…", expected_cost_per_result_cents: 500000, confidence: "low", weighted_toward: "blend",
    });
    const out = await projectExpectedResultCost({ resultNoun: "lead", priorKnowledge: HISTORY, research: RESEARCH, generate });
    // bandHigh = max(777, 14000) * 1.5 = 21000. 500000 → clamped to 21000.
    expect(out.cents).toBe(21000);
  });

  it("falls back to the product's own typical cost when the LLM returns junk", async () => {
    const generate = gen({ reasoning: "x", expected_cost_per_result_cents: 0, confidence: "low", weighted_toward: "blend" });
    const out = await projectExpectedResultCost({ resultNoun: "lead", priorKnowledge: HISTORY, research: RESEARCH, generate });
    expect(out.cents).toBe(775); // history mid
    expect(out.weighted_toward).toBe("own_history");
    expect(out.confidence).toBe("moderate"); // objective_matched
  });

  it("falls back (never throws) when the LLM call errors", async () => {
    const generate = vi.fn(async () => { throw new Error("router down"); });
    const out = await projectExpectedResultCost({ resultNoun: "lead", priorKnowledge: HISTORY, generate });
    expect(out.cents).toBe(775);
  });
});

describe("normalizeFunnelToResearch", () => {
  const est = {
    cpm_cents: { low: 1000, mid: 1500, high: 2000, confidence: "high", sources: [{ name: "A", year: 2024 }] },
    ctr_pct: { low: 1, mid: 1.2, high: 1.5, confidence: "moderate", sources: [{ name: "B" }] },
    cvr_pct: { low: 2, mid: 2.5, high: 3, confidence: "low", sources: [{ name: "C", year: 2025 }] },
  };

  it("projects a CPA band and takes the weakest confidence + a cited source", () => {
    const r = normalizeFunnelToResearch(est);
    expect(r.low).toBeGreaterThan(0);
    expect(r.high).toBeGreaterThanOrEqual(r.low);
    expect(r.confidence).toBe("low"); // weakest of high/moderate/low
    expect(r.source).toBe("C (2025)"); // cvr source preferred
  });

  it("returns null when the estimator declined or lacks a metric", () => {
    expect(normalizeFunnelToResearch(null)).toBeNull();
    expect(normalizeFunnelToResearch({ declined: true })).toBeNull();
    expect(normalizeFunnelToResearch({ cpm_cents: est.cpm_cents, ctr_pct: est.ctr_pct })).toBeNull();
  });
});
