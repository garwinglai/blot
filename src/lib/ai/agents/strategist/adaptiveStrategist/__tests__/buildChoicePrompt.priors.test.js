import { describe, it, expect } from "vitest";
import { buildChoicePrompt } from "../buildChoicePrompt";
import { buildPriorKnowledge } from "@/services/analysis/priorKnowledge";

const base = {
  manifest: { objective: "present" },
  menu: { objectives: ["OUTCOME_SALES"], events_by_objective: { OUTCOME_SALES: ["PURCHASE"] } },
  numbers: { valuePerConversionCents: 5000, marginPercent: 60, breakEvenCpaCents: 3000, targetCpaCents: 2100 },
  contextSnapshot: { business: { name: "Acme", products: [{ id: "p1", name: "Widget", aov_cents: 5000, margin_pct: 60 }] } },
};

const priorRow = {
  product_id: "p1", objective: "OUTCOME_SALES", created_at: "2026-02-01",
  cpa_cents: 800, roas: 2.5, daily_budget_cents: 5000, duration_days: 14, optimization_event: "Purchase",
  winning_angles: [], losing_angles: [],
  creative_insights: { observations: [{ confidence: "high", meta_allocated: false, winner: { genome: { angle: "urgency" } }, losers: [{ genome: { angle: "feature" } }] }] },
};

describe("buildChoicePrompt — prior knowledge injection", () => {
  it("omits the prior-knowledge section entirely when there are no priors", () => {
    const prompt = buildChoicePrompt({ ...base, priorKnowledge: null });
    expect(prompt).not.toMatch(/What this product has done before/);
  });

  it("injects the reference-not-rules block when priors exist", () => {
    const priorKnowledge = buildPriorKnowledge([priorRow], { objective: "OUTCOME_SALES", productId: "p1" });
    const prompt = buildChoicePrompt({ ...base, priorKnowledge, productName: "Widget" });
    expect(prompt).toMatch(/## What this product has done before \(reference, not rules\)/);
    expect(prompt).toMatch(/knowledge, not instructions/);
    expect(prompt).toMatch(/urgency/); // proven angle surfaced
    expect(prompt).toMatch(/starting hypotheses/); // planning framing
    expect(prompt).toMatch(/back your own judgment/);
  });

  it("places priors after the economics block and before strategy principles", () => {
    const priorKnowledge = buildPriorKnowledge([priorRow], { objective: "OUTCOME_SALES", productId: "p1" });
    const prompt = buildChoicePrompt({ ...base, priorKnowledge, productName: "Widget" });
    const econIdx = prompt.indexOf("## Economics already computed");
    const priorIdx = prompt.indexOf("## What this product has done before");
    const principlesIdx = prompt.indexOf("## Strategy principles");
    expect(econIdx).toBeLessThan(priorIdx);
    expect(priorIdx).toBeLessThan(principlesIdx);
  });
});
