import { describe, it, expect } from "vitest";
import { runAdaptiveArticulation } from "../runAdaptiveArticulation";
import { buildSalesPlan } from "@/lib/ads/plan/buildSalesPlan";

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
