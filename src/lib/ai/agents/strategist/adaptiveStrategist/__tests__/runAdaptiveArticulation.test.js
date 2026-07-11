import { describe, it, expect } from "vitest";
import { runAdaptiveArticulation } from "../runAdaptiveArticulation";
import { buildSalesPlan } from "@/lib/ads/plan/buildSalesPlan";
import { buildUpperFunnelPlan } from "@/lib/ads/plan/buildUpperFunnelPlan";

const CONTEXT = {
  business: { name: "Acme Candles", products: [{ id: "prod_1", name: "Candle", price_cents: 4500, margin_pct: 55 }], cohort: null },
  meta: { pixel_id: "px_99", audiences: [] },
};
const DRAFT = {
  user_inputs: {
    product_id_choice: "prod_1",
    budget_intent: { amount_cents: 50000, period: "daily", duration_days: 14 },
    geo_intent: { country: "US", states: [] },
    customer_list_choice: "cold_prospecting",
  },
  blot_decisions: { existing: "kept" },
};

// A stub strategist that picks SALES and routes through the REAL buildSalesPlan,
// mirroring runAdaptiveStrategist's contract without an LLM call.
function stubStrategist({ builderInput, economics }) {
  const structure = buildSalesPlan(builderInput);
  return Promise.resolve({
    ok: true,
    choice: { objective: "OUTCOME_SALES", conversion_event: "PURCHASE", angle_directions: [], restraint_reasons: [] },
    structure,
    grounding: { numbers: { breakEvenCpaCents: 2475, targetCpaCents: economics ? 1732 : null } },
  });
}

describe("runAdaptiveArticulation — flag-gated adaptive branch (wire-in increment 3)", () => {
  it("stamps a campaigns[] proposed_plan + adaptive decision_context on success", async () => {
    const r = await runAdaptiveArticulation({ workingDraft: DRAFT, contextSnapshot: CONTEXT, runStrategist: stubStrategist });
    expect(r.ok).toBe(true);
    expect(r.source).toBe("adaptive_strategist");
    const bd = r.workingDraft.blot_decisions;
    expect(bd.proposed_plan.campaigns).toHaveLength(1);
    expect(bd.proposed_plan.campaigns[0].objective).toBe("OUTCOME_SALES");
    expect(bd.proposed_plan_meta.source).toBe("adaptive_strategist");
    expect(bd.existing).toBe("kept"); // preserves prior blot_decisions
  });

  it("decision_context carries economics downstream reads (target_cpa, break_even, objective)", async () => {
    const r = await runAdaptiveArticulation({ workingDraft: DRAFT, contextSnapshot: CONTEXT, runStrategist: stubStrategist });
    const primary = r.workingDraft.blot_decisions.decision_context.recommendation.primary_path;
    expect(primary.objective).toBe("OUTCOME_SALES");
    expect(primary.target_cpa_cents).toBe(1732); // from buildSalesPlan economics
    expect(primary.break_even_cpa_cents).toBe(2475); // from grounding.numbers
    expect(primary.optimization_event).toBeTruthy();
  });

  it("conversion: the grounded expected cost per result reaches decision_context.expected_outcome (what the brief reads)", async () => {
    const sales = (args) => {
      const structure = buildSalesPlan(args.builderInput);
      return Promise.resolve({
        ok: true,
        choice: { objective: "OUTCOME_SALES", conversion_event: "PURCHASE", angle_directions: [], restraint_reasons: [] },
        structure,
        grounding: {
          numbers: { breakEvenCpaCents: 2475, targetCpaCents: 1732 },
          // What projectConversionExpectedCost returns, threaded by runAdaptiveStrategist.
          expected_outcome: {
            cents: 800, confidence: "high", source: "2 past campaigns for Candle",
            rationale: "own recent clean history beats the category guess", weighted_toward: "own_history",
          },
        },
      });
    };
    const r = await runAdaptiveArticulation({ workingDraft: DRAFT, contextSnapshot: CONTEXT, runStrategist: sales });
    const primary = r.workingDraft.blot_decisions.decision_context.recommendation.primary_path;
    // Before this feature the adaptive path hardcoded expected_outcome: null.
    expect(primary.expected_outcome).toMatchObject({
      projected_cpa_cents: 800, // llmPlanToPlanData reads this into expected_cpa_cents
      confidence: "high",
      source: "2 past campaigns for Candle",
      weighted_toward: "own_history",
    });
    // Conversion objective still carries its deterministic ceiling untouched.
    expect(primary.target_cpa_cents).toBe(1732);
  });

  it("conversion: expected_outcome stays null when the projection declines (no history/research)", async () => {
    const r = await runAdaptiveArticulation({ workingDraft: DRAFT, contextSnapshot: CONTEXT, runStrategist: stubStrategist });
    const primary = r.workingDraft.blot_decisions.decision_context.recommendation.primary_path;
    expect(primary.expected_outcome).toBeNull(); // stubStrategist grounding has no expected_outcome
  });

  it("falls back (ok:false, draft unchanged) when the strategist declines", async () => {
    const decline = () => Promise.resolve({ ok: false, reason: "no_viable_path" });
    const r = await runAdaptiveArticulation({ workingDraft: DRAFT, contextSnapshot: CONTEXT, runStrategist: decline });
    expect(r.ok).toBe(false);
    expect(r.workingDraft).toBe(DRAFT); // unchanged reference → caller falls through
  });

  it("falls back when the strategist throws (never a dead end)", async () => {
    const boom = () => Promise.reject(new Error("model down"));
    const r = await runAdaptiveArticulation({ workingDraft: DRAFT, contextSnapshot: CONTEXT, runStrategist: boom });
    expect(r.ok).toBe(false);
    expect(r.source).toBeNull();
  });

  it("threads the user's explicit objective/goal (statedIntent) to the strategist", async () => {
    let seenIntent;
    const spy = (args) => { seenIntent = args.statedIntent; return stubStrategist(args); };
    const draftWithAsk = {
      ...DRAFT,
      user_inputs: { ...DRAFT.user_inputs, objective_preference: "OUTCOME_TRAFFIC", campaign_goal: "send people to the blog" },
    };
    await runAdaptiveArticulation({ workingDraft: draftWithAsk, contextSnapshot: CONTEXT, runStrategist: spy });
    expect(seenIntent).toEqual({ objective: "OUTCOME_TRAFFIC", goal: "send people to the blog" });
  });

  it("passes null statedIntent when the user named no objective (default inference)", async () => {
    let seenIntent = "unset";
    const spy = (args) => { seenIntent = args.statedIntent; return stubStrategist(args); };
    await runAdaptiveArticulation({ workingDraft: DRAFT, contextSnapshot: CONTEXT, runStrategist: spy });
    expect(seenIntent).toBeNull();
  });

  it("carries objective_advisory into decision_context for the honor-but-advise note", async () => {
    const advise = (args) => {
      const structure = buildSalesPlan(args.builderInput);
      return Promise.resolve({
        ok: true,
        choice: {
          objective: "OUTCOME_TRAFFIC", conversion_event: "LINK_CLICK",
          angle_directions: [], restraint_reasons: [],
          objective_advisory: "You asked for Traffic; Sales usually returns more for a product like this.",
        },
        structure,
        grounding: { numbers: { breakEvenCpaCents: 2475, targetCpaCents: 1732 } },
      });
    };
    const r = await runAdaptiveArticulation({ workingDraft: DRAFT, contextSnapshot: CONTEXT, runStrategist: advise });
    const primary = r.workingDraft.blot_decisions.decision_context.recommendation.primary_path;
    expect(primary.objective_advisory).toMatch(/Sales usually returns more/);
  });

  // Upper-funnel objectives have no conversion value, so the decision context
  // must NOT backfill a CPA from the strategy-independent grounding numbers —
  // that phantom CPA would flow to plan_data and the analysis ledger, making
  // future Blot judge reach against a sale bar. The builder returns null CPA +
  // a cost-per-result; the decision context must carry exactly that.
  it("upper-funnel: null CPA bar, no backfill from grounding numbers", async () => {
    const traffic = (args) => {
      const structure = buildUpperFunnelPlan("OUTCOME_TRAFFIC", {
        ...args.builderInput,
        optimization_event: "LINK_CLICK",
        expected_cost_per_result_cents: 800,
      });
      return Promise.resolve({
        ok: true,
        choice: { objective: "OUTCOME_TRAFFIC", conversion_event: "LINK_CLICK", angle_directions: [], restraint_reasons: [] },
        structure,
        // Grounding still carries conversion numbers (product has price/margin) —
        // the gate must ignore them for an upper-funnel objective.
        grounding: { numbers: { breakEvenCpaCents: 2475, targetCpaCents: 1732 } },
      });
    };
    const r = await runAdaptiveArticulation({ workingDraft: DRAFT, contextSnapshot: CONTEXT, runStrategist: traffic });
    const primary = r.workingDraft.blot_decisions.decision_context.recommendation.primary_path;
    expect(primary.objective).toBe("OUTCOME_TRAFFIC");
    expect(primary.target_cpa_cents).toBeNull(); // NOT 1732 — no sale to break even on
    expect(primary.break_even_cpa_cents).toBeNull(); // NOT 2475
    expect(primary.expected_cost_per_result_cents).toBe(800); // the real bar, from the builder
  });

  it("upper-funnel: the grounded cost-per-result bar reaches decision_context (bar + confidence + source + volume)", async () => {
    const traffic = (args) => {
      const structure = buildUpperFunnelPlan("OUTCOME_TRAFFIC", {
        ...args.builderInput,
        optimization_event: "LINK_CLICK",
        expected_cost_per_result_cents: 100, // as if grounded upstream
      });
      return Promise.resolve({
        ok: true,
        choice: { objective: "OUTCOME_TRAFFIC", conversion_event: "LINK_CLICK", angle_directions: [], restraint_reasons: [] },
        structure,
        grounding: {
          numbers: { breakEvenCpaCents: 2475, targetCpaCents: 1732 },
          // What groundUpperFunnelResultCost returns, threaded by runAdaptiveStrategist.
          result_cost: { cents: 100, confidence: "moderate", source: "WordStream (2025)" },
        },
      });
    };
    const r = await runAdaptiveArticulation({ workingDraft: DRAFT, contextSnapshot: CONTEXT, runStrategist: traffic });
    const primary = r.workingDraft.blot_decisions.decision_context.recommendation.primary_path;
    expect(primary.target_cpa_cents).toBeNull();
    expect(primary.break_even_cpa_cents).toBeNull();
    expect(primary.expected_cost_per_result_cents).toBe(100);
    expect(primary.expected_cost_per_result_confidence).toBe("moderate");
    expect(primary.expected_cost_per_result_source).toBe("WordStream (2025)");
    expect(primary.projected_weekly_results).toBeGreaterThan(0); // builder projected volume from the cost
  });

  it("end-to-end: proposed_plan preserves money-critical fields through buildSalesPlan", async () => {
    const ctxWithList = {
      ...CONTEXT,
      meta: { pixel_id: "px_99", audiences: [{ id: "aud_1", name: "Customers", past_customers_audience_id: "6000001" }] },
    };
    const draftWithList = { ...DRAFT, user_inputs: { ...DRAFT.user_inputs, customer_list_choice: "aud_1" } };
    const r = await runAdaptiveArticulation({ workingDraft: draftWithList, contextSnapshot: ctxWithList, runStrategist: stubStrategist });
    const adSet = r.workingDraft.blot_decisions.proposed_plan.campaigns[0].ad_sets[0];
    expect(adSet.targeting.excluded_custom_audiences[0].audience_id).toBe("6000001");
  });
});
