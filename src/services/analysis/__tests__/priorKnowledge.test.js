import { describe, it, expect } from "vitest";
import { buildPriorKnowledge } from "../priorKnowledge";
import { formatPriorKnowledge } from "../formatPriorKnowledge";

// A graded observation the way capture writes it into creative_insights.
function read({ angle, confidence = "high", meta_allocated = false, losers = [] }) {
  return { confidence, meta_allocated, winner: { genome: { angle } }, losers: losers.map((a) => ({ genome: { angle: a } })) };
}
function row({ product_id = "prod_1", objective = "OUTCOME_SALES", created_at = "2026-03-01", cpa_cents = 900, roas = 2.2, daily_budget_cents = 5000, duration_days = 14, optimization_event = "Purchase", winning_angles = [], losing_angles = [], observations = null }) {
  return { product_id, objective, created_at, cpa_cents, roas, daily_budget_cents, duration_days, optimization_event, winning_angles, losing_angles, creative_insights: observations ? { observations } : null };
}

describe("buildPriorKnowledge", () => {
  it("returns null when there are no rows", () => {
    expect(buildPriorKnowledge([])).toBeNull();
    expect(buildPriorKnowledge(null)).toBeNull();
  });

  it("scopes to one product when productId given (learnings load account-wide)", () => {
    const rows = [
      row({ product_id: "prod_1", cpa_cents: 800 }),
      row({ product_id: "prod_2", cpa_cents: 5000 }),
    ];
    const p = buildPriorKnowledge(rows, { productId: "prod_1" });
    expect(p.campaign_count).toBe(1);
    expect(p.economics.cpa_cents.mid).toBe(800); // prod_2's 5000 excluded
    expect(buildPriorKnowledge(rows, { productId: "prod_missing" })).toBeNull();
  });

  it("keeps provisional (in_progress) rows OUT of the settled bands, surfaces them as in_flight", () => {
    const rows = [
      row({ cpa_cents: 800, created_at: "2026-01-01" }),
      row({ cpa_cents: 1000, created_at: "2026-02-01" }),
      // Still-running campaign — must not enter the economics band.
      { ...row({ cpa_cents: 5000, winning_angles: ["speed"], created_at: "2026-03-01" }), blot_assessment: "in_progress" },
    ];
    const p = buildPriorKnowledge(rows);
    expect(p.campaign_count).toBe(2); // provisional excluded from settled count
    expect(p.economics.cpa_cents).toEqual({ low: 800, mid: 1000, high: 1000 }); // 5000 NOT in band
    expect(p.in_flight).toHaveLength(1);
    expect(p.in_flight[0]).toMatchObject({ provisional: true, cpa_cents: 5000, emerging_winning_angles: ["speed"] });
  });

  it("returns in_flight-only priors when a product has just a running campaign", () => {
    const rows = [{ ...row({ cpa_cents: 4200 }), blot_assessment: "in_progress" }];
    const p = buildPriorKnowledge(rows);
    expect(p.campaign_count).toBe(0);
    expect(p.economics.cpa_cents).toBeNull();
    expect(p.in_flight).toHaveLength(1);
    // The analysis block still renders (was previously dropped on campaign_count 0).
    const block = formatPriorKnowledge(p, { mode: "analysis" });
    expect(block).toContain("Still in flight");
    expect(block).toContain("No finished campaigns");
  });

  it("recognizes the planner loader's `assessment` field name too", () => {
    const rows = [{ ...row({ cpa_cents: 3000 }), assessment: "in_progress" }];
    const p = buildPriorKnowledge(rows);
    expect(p.campaign_count).toBe(0);
    expect(p.in_flight).toHaveLength(1);
  });

  it("builds the economics band from the product's own CPA/ROAS history", () => {
    const p = buildPriorKnowledge([
      row({ cpa_cents: 700, roas: 2.8, created_at: "2026-01-01" }),
      row({ cpa_cents: 900, roas: 2.2, created_at: "2026-02-01" }),
      row({ cpa_cents: 1100, roas: 1.9, created_at: "2026-03-01" }),
    ]);
    expect(p.campaign_count).toBe(3);
    expect(p.economics.cpa_cents).toEqual({ low: 700, mid: 900, high: 1100 });
    expect(p.economics.roas.low).toBe(1.9);
    expect(p.last_run_date).toBe("2026-03-01");
  });

  it("uses ONLY same-objective priors and returns null when none match", () => {
    const rows = [
      row({ objective: "OUTCOME_SALES", cpa_cents: 800 }),
      row({ objective: "Lead Generation", cpa_cents: 300 }),
    ];
    const sales = buildPriorKnowledge(rows, { objective: "OUTCOME_SALES" });
    expect(sales.campaign_count).toBe(1); // the Lead row (300) is excluded
    expect(sales.economics.cpa_cents.mid).toBe(800);
    expect(sales.objective_matched).toBe(true);

    // No same-objective prior → NO anchor (a Lead/Sales cost can't stand in for
    // an app-install cost). Returns null, not a cross-objective blend.
    const app = buildPriorKnowledge(rows, { objective: "OUTCOME_APP_PROMOTION" });
    expect(app).toBeNull();
  });

  it("classifies angles: fair win = proven, Meta pick = meta_favored, fair loss = weak", () => {
    const p = buildPriorKnowledge([
      row({ observations: [
        read({ angle: "urgency", confidence: "high", losers: ["feature"] }),          // fair win + fair loss
        read({ angle: "discount", confidence: "moderate", meta_allocated: true, losers: ["value"] }), // Meta pick; value starved
      ] }),
    ]);
    expect(p.creative.proven.map((x) => x.angle)).toEqual(["urgency"]);
    expect(p.creative.meta_favored.map((x) => x.angle)).toEqual(["discount"]);
    expect(p.creative.weak.map((x) => x.angle)).toEqual(["feature"]);
    // value was Meta-starved → never condemned
    expect(p.creative.weak.map((x) => x.angle)).not.toContain("value");
  });

  it("a repeated fair win is graded high even if each single read was moderate", () => {
    const p = buildPriorKnowledge([
      row({ created_at: "2026-01-01", observations: [read({ angle: "urgency", confidence: "moderate" })] }),
      row({ created_at: "2026-02-01", observations: [read({ angle: "urgency", confidence: "moderate" })] }),
    ]);
    const urgency = p.creative.proven.find((x) => x.angle === "urgency");
    expect(urgency.won_campaigns).toBe(2);
    expect(urgency.confidence).toBe("high");
  });

  it("an angle that ever won a fair test is never listed as weak", () => {
    const p = buildPriorKnowledge([
      row({ observations: [read({ angle: "urgency", confidence: "high" })] }),
      row({ observations: [read({ angle: "social", confidence: "high", losers: ["urgency"] })] }),
    ]);
    expect(p.creative.proven.map((x) => x.angle)).toContain("urgency");
    expect(p.creative.weak.map((x) => x.angle)).not.toContain("urgency");
  });

  it("falls back to flat angle lists when a row has no graded observations", () => {
    const p = buildPriorKnowledge([row({ winning_angles: ["bold_claim"], losing_angles: ["soft_sell"] })]);
    expect(p.creative.proven.map((x) => x.angle)).toContain("bold_claim");
    expect(p.creative.weak.map((x) => x.angle)).toContain("soft_sell");
  });

  it("summarizes config with medians", () => {
    const p = buildPriorKnowledge([
      row({ daily_budget_cents: 3000, duration_days: 7, optimization_event: "Purchase" }),
      row({ daily_budget_cents: 5000, duration_days: 14, optimization_event: "Add to cart" }),
      row({ daily_budget_cents: 9000, duration_days: 21, optimization_event: "Purchase" }),
    ]);
    expect(p.config.typical_daily_budget_cents).toBe(5000);
    expect(p.config.typical_duration_days).toBe(14);
    expect(p.config.optimization_events.sort()).toEqual(["Add to cart", "Purchase"]);
  });
});

describe("formatPriorKnowledge", () => {
  const priors = buildPriorKnowledge([
    row({ cpa_cents: 700, roas: 2.8, observations: [read({ angle: "urgency", confidence: "high", losers: ["feature"] }), read({ angle: "discount", meta_allocated: true, confidence: "moderate" })] }),
    row({ cpa_cents: 1100, roas: 1.9, observations: [read({ angle: "urgency", confidence: "high" })] }),
  ], { objective: "OUTCOME_SALES" });

  it("returns '' when there are no priors", () => {
    expect(formatPriorKnowledge(null, { mode: "planning" })).toBe("");
  });

  it("planning framing = starting hypotheses, keep testing", () => {
    const txt = formatPriorKnowledge(priors, { mode: "planning", productName: "Widget" });
    expect(txt).toMatch(/knowledge, not instructions/);
    expect(txt).toMatch(/starting hypotheses/);
    expect(txt).toMatch(/back your own judgment/);
    expect(txt).toMatch(/urgency/);
    expect(txt).toMatch(/\$7\.00/); // CPA band in dollars
  });

  it("analysis framing = judge against history, live data wins", () => {
    const txt = formatPriorKnowledge(priors, { mode: "analysis" });
    expect(txt).toMatch(/live data is the truth/);
    expect(txt).toMatch(/wins for this verdict/);
  });

  it("labels Meta's pick distinctly from a fair win", () => {
    const txt = formatPriorKnowledge(priors, { mode: "planning" });
    expect(txt).toMatch(/Meta has repeatedly favored/);
    expect(txt).toMatch(/discount/);
  });
});
