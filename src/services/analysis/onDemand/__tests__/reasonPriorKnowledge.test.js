import { describe, it, expect } from "vitest";
import { buildReasonRequest } from "../reason";
import { buildPriorKnowledge } from "@/services/analysis/priorKnowledge";

const factSheet = { status: "ok", campaign_state: "active" };
const priorRow = {
  product_id: "p1", objective: "OUTCOME_SALES", created_at: "2026-02-01",
  cpa_cents: 800, roas: 2.5, daily_budget_cents: 5000, duration_days: 14, optimization_event: "Purchase",
  winning_angles: [], losing_angles: [],
  creative_insights: { observations: [{ confidence: "high", meta_allocated: false, winner: { genome: { angle: "urgency" } }, losers: [] }] },
};

describe("buildReasonRequest — prior knowledge injection", () => {
  it("omits the block when there are no priors", () => {
    const req = buildReasonRequest(factSheet, { campaignName: "C", objective: "OUTCOME_SALES", priorKnowledge: null });
    expect(req.messages[0].content[0].text).not.toMatch(/WHAT THIS PRODUCT HAS DONE BEFORE/);
  });

  it("injects the analysis-framed block when priors exist (live data wins)", () => {
    const priorKnowledge = buildPriorKnowledge([priorRow], { objective: "OUTCOME_SALES", productId: "p1" });
    const req = buildReasonRequest(factSheet, { campaignName: "C", objective: "OUTCOME_SALES", priorKnowledge, productName: "Widget" });
    const text = req.messages[0].content[0].text;
    expect(text).toMatch(/## WHAT THIS PRODUCT HAS DONE BEFORE \(reference, not rules\)/);
    expect(text).toMatch(/urgency/);
    expect(text).toMatch(/live data is the truth/); // analysis framing, not planning
    expect(text).not.toMatch(/starting hypotheses/);
  });
});
