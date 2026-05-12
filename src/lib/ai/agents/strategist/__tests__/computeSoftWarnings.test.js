/**
 * computeSoftWarnings smoke tests.
 */

import { describe, it, expect } from "vitest";
import { computeSoftWarnings } from "../computeSoftWarnings";
import { emptyWorkingDraft } from "../schema";

function makePlan({ adSetCount = 1, retention = false } = {}) {
  const adSets = [];
  for (let i = 0; i < adSetCount; i++) {
    adSets.push({
      name: i === 0 ? "Cold prospecting" : `Ad set ${i}`,
      audience_role: i === 0 ? "cold" : (retention && i === 1 ? "retention" : "cold"),
      optimization_event: "INITIATE_CHECKOUT",
    });
  }
  return {
    campaigns: [{
      purpose: "combined",
      delivery_type: "MANUAL_CBO_ADVANTAGE_AUDIENCE",
      ad_sets: adSets,
    }],
  };
}

function draftWith({ withPlan = true, target_cpa_cents, daily_budget_cents, adSetCount = 1, retention = false }) {
  const d = emptyWorkingDraft();
  d.user_inputs.budget_intent = { amount_cents: daily_budget_cents, period: "daily", duration_days: 14, start_date: null };
  if (withPlan) d.blot_decisions.proposed_plan = makePlan({ adSetCount, retention });
  d.blot_decisions.target_cpa_cents = target_cpa_cents;
  return d;
}

const baseContext = {
  brand_kit: { industry: "Fashion & Apparel", aov_cents_default: null, margin_pct_default: null },
};

describe("computeSoftWarnings", () => {
  it("returns empty when draft lacks proposed_plan + target_cpa + budget", () => {
    expect(computeSoftWarnings({ draft: emptyWorkingDraft(), contextSnapshot: baseContext })).toEqual([]);
  });

  it("returns empty when null draft", () => {
    expect(computeSoftWarnings({ draft: null, contextSnapshot: baseContext })).toEqual([]);
  });

  it("flags learning-phase risk when daily budget is too low for target CPA", () => {
    const draft = draftWith({ target_cpa_cents: 5000, daily_budget_cents: 1000 });
    const out = computeSoftWarnings({ draft, contextSnapshot: baseContext });
    const learning = out.find((w) => w.source === "learningPhaseViability");
    expect(learning).toBeTruthy();
    expect(["warn", "critical"]).toContain(learning.severity);
    expect(learning.computed_at).toBeTruthy();
  });

  it("flags CPA over break-even when calibrated CPA exceeds break-even", () => {
    const draft = draftWith({ target_cpa_cents: 1500, daily_budget_cents: 10000 });
    draft.user_inputs.aov_override_cents = 5000;  // $50 AOV
    draft.user_inputs.margin_override_pct = 30;   // 30% margin → break-even = $15
    const ctx = {
      brand_kit: baseContext.brand_kit,
      meta: { calibrated_metrics: { cpa_blended_cents: 2500 } }, // $25 — way over break-even $15
    };
    const out = computeSoftWarnings({ draft, contextSnapshot: ctx });
    const cpa = out.find((w) => w.source === "checkCpaSanity");
    expect(cpa).toBeTruthy();
    expect(cpa.message).toMatch(/above break-even/);
  });

  it("does not flag CPA when calibrated_metrics is missing", () => {
    const draft = draftWith({ target_cpa_cents: 1500, daily_budget_cents: 10000 });
    draft.user_inputs.aov_override_cents = 5000;
    draft.user_inputs.margin_override_pct = 30;
    const out = computeSoftWarnings({ draft, contextSnapshot: baseContext });
    expect(out.find((w) => w.source === "checkCpaSanity")).toBeUndefined();
  });

  it("flags low audience match rate when plan has a retention ad set + customer_list_choice", () => {
    const draft = draftWith({ target_cpa_cents: 1500, daily_budget_cents: 10000, adSetCount: 2, retention: true });
    draft.user_inputs.customer_list_choice = "aud_x";
    const ctx = {
      brand_kit: baseContext.brand_kit,
      meta: {
        audiences: [{ id: "aud_x", name: "Past customers", row_count: 1000, meta_match_count: 250 }],
      },
    };
    const out = computeSoftWarnings({ draft, contextSnapshot: ctx });
    const aud = out.find((w) => w.source === "audienceStrategy");
    expect(aud).toBeTruthy();
    expect(aud.message).toMatch(/match rate/);
  });

  it("does NOT flag audience match rate when plan has no retention ad set", () => {
    const draft = draftWith({ target_cpa_cents: 1500, daily_budget_cents: 10000, adSetCount: 1 });
    draft.user_inputs.customer_list_choice = "aud_x";
    const ctx = {
      brand_kit: baseContext.brand_kit,
      meta: {
        audiences: [{ id: "aud_x", name: "Past customers", row_count: 1000, meta_match_count: 250 }],
      },
    };
    const out = computeSoftWarnings({ draft, contextSnapshot: ctx });
    expect(out.find((w) => w.source === "audienceStrategy")).toBeUndefined();
  });
});
