import { describe, it, expect, vi } from "vitest";

// ⚠️ ONE DECIDER. Any model call on the decided path fails the test outright.
vi.mock("@/lib/ai/core/router", () => ({
  generateObjectWithFallback: vi.fn(async () => { throw new Error("a decided strategy must not ask a model"); }),
  generateTextWithFallback: vi.fn(async () => { throw new Error("a decided strategy must not ask a model"); }),
}));

const { choiceFromStrategy, expectedOutcomeFromPin } = await import("../strategyChoice");
const { StrategyChoiceSchema } = await import("@/lib/ai/agents/strategist/adaptiveStrategist/choiceSchema");
const { isLegalChoice } = await import("@/lib/ads/guardrails/legalOptions");
const { runAdaptiveArticulation } = await import("@/lib/ai/agents/strategist/adaptiveStrategist/runAdaptiveArticulation");

const ad = (angle, buyer_reason = "it saves them hours") => ({ angle, buyer_reason });
const strategy = (over = {}) => ({
  objective: "SALES", bid_posture: "neutral", test_plan: { question: "Which reason to buy wins?" },
  opening: "A test.", ads: [ad("Time back"), ad("Time back"), ad("No agency fee", "agencies cost more")], ...over,
});

describe("choiceFromStrategy", () => {
  it("is a choice the pipeline accepts and can route", () => {
    for (const objective of ["SALES", "LEADS"]) {
      const choice = StrategyChoiceSchema.parse(choiceFromStrategy(strategy({ objective })));
      expect(isLegalChoice(choice.objective, choice.conversion_event).legal).toBe(true);
    }
  });

  it("carries the strategy's objective and cost posture, not a new opinion", () => {
    const choice = choiceFromStrategy(strategy({ objective: "LEADS", bid_posture: "profit_protective" }));
    expect(choice).toMatchObject({ objective: "OUTCOME_LEADS", conversion_event: "LEAD", cpa_target_posture: "protect_margin", budget_control: "cbo" });
  });

  it("builds the structure the strategy decided", () => {
    const retention = { customer_list_id: "l1", retention_ad_set: true, budget_control: "abo", why: "They reorder." };
    expect(choiceFromStrategy(strategy({ structure: retention }))).toMatchObject({ structure_approach: "prospecting_plus_retention", budget_control: "abo" });
    const single = { customer_list_id: "l1", retention_ad_set: false, budget_control: "cbo", why: "Exclude buyers only." };
    expect(choiceFromStrategy(strategy({ structure: single }))).toMatchObject({ structure_approach: "prospecting_only", budget_control: "cbo" });
  });

  it("optimizes for the event the strategy chose, not the objective's default", () => {
    expect(choiceFromStrategy(strategy({ optimization_event: "ADD_TO_CART" })).conversion_event).toBe("ADD_TO_CART");
    expect(choiceFromStrategy(strategy({ objective: "LEADS", optimization_event: "COMPLETE_REGISTRATION" })).conversion_event).toBe("COMPLETE_REGISTRATION");
  });

  it("names each angle once", () => {
    expect(choiceFromStrategy(strategy()).angle_directions.map((a) => a.name)).toEqual(["Time back", "No agency fee"]);
  });
});

describe("the priced cost", () => {
  it("comes from the pin propose_strategy wrote", () => {
    expect(expectedOutcomeFromPin({ projected_cpa_cents: 9412, projected_confidence: "medium", projected_source: "category_research" }))
      .toMatchObject({ cents: 9412, confidence: "medium", source: "category_research" });
    expect(expectedOutcomeFromPin(null)).toBeNull();
  });
});

describe("building a decided strategy", () => {
  it("routes through the real strategist without calling a model", async () => {
    const workingDraft = {
      user_inputs: {
        product_id_choice: "prod_1", objective_choice: "OUTCOME_SALES",
        budget_intent: { amount_cents: 50000, period: "daily", duration_days: 14 },
        geo_intent: { country: "US", states: [] }, customer_list_choice: "cold_prospecting",
      },
      blot_decisions: {},
    };
    const contextSnapshot = {
      business: { name: "Acme Candles", products: [{ id: "prod_1", name: "Candle", price_cents: 4500, margin_pct: 55 }], cohort: null },
      meta: { pixel_id: "px_99", audiences: [] },
    };
    const decided = { choice: choiceFromStrategy(strategy()), expectedOutcome: { cents: 3000, confidence: "medium", source: "category_research" } };

    const r = await runAdaptiveArticulation({ workingDraft, contextSnapshot, decided });

    expect(r.ok).toBe(true);
    const primary = r.workingDraft.blot_decisions.decision_context.recommendation.primary_path;
    expect(primary.objective).toBe("OUTCOME_SALES");
    expect(primary.expected_outcome).toMatchObject({ projected_cpa_cents: 3000 });
  });

  /** A profit_protective posture is a cost cap at break-even. It used to be dropped between the builder and the plan. */
  it("keeps the cost cap a profit-protective strategy asked for", async () => {
    const workingDraft = {
      user_inputs: {
        product_id_choice: "prod_1", objective_choice: "OUTCOME_SALES", bid_posture: "profit_protective",
        budget_intent: { amount_cents: 50000, period: "daily", duration_days: 14 },
        geo_intent: { country: "US", states: [] }, customer_list_choice: "cold_prospecting",
      },
      blot_decisions: {},
    };
    const contextSnapshot = {
      business: { name: "Acme Candles", products: [{ id: "prod_1", name: "Candle", price_cents: 4500, margin_pct: 55 }], cohort: null },
      meta: { pixel_id: "px_99", audiences: [] },
    };
    const choice = choiceFromStrategy(strategy({ bid_posture: "profit_protective" }));
    const r = await runAdaptiveArticulation({ workingDraft, contextSnapshot, decided: { choice, expectedOutcome: null } });

    const campaign = r.workingDraft.blot_decisions.proposed_plan.campaigns[0];
    expect(campaign.bid_strategy).toBe("COST_CAP");
    expect(campaign.bid_amount_cents).toBeGreaterThan(0);
  });

  /** buildLeadsPlan reads the event as `conversion_event`; it used to be handed only `optimization_event`. */
  it("reaches a Leads ad set with the event the strategy chose", async () => {
    const workingDraft = {
      user_inputs: {
        product_id_choice: "prod_1", objective_choice: "OUTCOME_LEADS", conversion_location_choice: "WEBSITE",
        budget_intent: { amount_cents: 50000, period: "daily", duration_days: 14 },
        geo_intent: { country: "US", states: [] }, customer_list_choice: "cold_prospecting",
      },
      blot_decisions: {},
    };
    const contextSnapshot = {
      business: { name: "Acme Studio", products: [{ id: "prod_1", name: "Shoot", price_cents: 180000, margin_pct: 55 }], cohort: null },
      meta: { pixel_id: "px_99", audiences: [] },
    };
    const choice = choiceFromStrategy(strategy({ objective: "LEADS", optimization_event: "COMPLETE_REGISTRATION" }));
    const r = await runAdaptiveArticulation({ workingDraft, contextSnapshot, decided: { choice, expectedOutcome: null } });

    expect(r.ok).toBe(true);
    const adSet = r.workingDraft.blot_decisions.proposed_plan.campaigns[0].ad_sets[0];
    expect(JSON.stringify(adSet)).toContain("COMPLETE_REGISTRATION");
  });
});
