/**
 * computeSoftWarnings smoke tests.
 */

import { describe, it, expect } from "vitest";
import { computeSoftWarnings } from "../computeSoftWarnings";
import { emptyWorkingDraft } from "../schema";

function draftWith({ archetype, target_cpa_cents, daily_budget_cents, ad_set_count = 1 }) {
  const d = emptyWorkingDraft();
  d.user_inputs.budget_intent = { amount_cents: daily_budget_cents, period: "daily", duration_days: 14, start_date: null };
  d.blot_decisions.archetype = archetype;
  d.blot_decisions.target_cpa_cents = target_cpa_cents;
  d.blot_decisions.ad_set_count = ad_set_count;
  return d;
}

const baseContext = {
  brand_kit: { industry: "Fashion & Apparel", aov_cents_default: null, margin_pct_default: null },
};

describe("computeSoftWarnings", () => {
  it("returns empty when draft lacks archetype + target_cpa + budget", () => {
    expect(computeSoftWarnings({ draft: emptyWorkingDraft(), contextSnapshot: baseContext })).toEqual([]);
  });

  it("returns empty when null draft", () => {
    expect(computeSoftWarnings({ draft: null, contextSnapshot: baseContext })).toEqual([]);
  });

  it("flags learning-phase risk when daily budget is too low for target CPA", () => {
    const draft = draftWith({ archetype: "BROAD_ACQUISITION", target_cpa_cents: 5000, daily_budget_cents: 1000 });
    const out = computeSoftWarnings({ draft, contextSnapshot: baseContext });
    const learning = out.find((w) => w.source === "learningPhaseViability");
    expect(learning).toBeTruthy();
    expect(["warn", "critical"]).toContain(learning.severity);
    expect(learning.computed_at).toBeTruthy();
  });

  it("flags CPA over break-even when calibrated CPA exceeds break-even", () => {
    const draft = draftWith({ archetype: "BROAD_ACQUISITION", target_cpa_cents: 1500, daily_budget_cents: 10000 });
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
    const draft = draftWith({ archetype: "BROAD_ACQUISITION", target_cpa_cents: 1500, daily_budget_cents: 10000 });
    draft.user_inputs.aov_override_cents = 5000;
    draft.user_inputs.margin_override_pct = 30;
    const out = computeSoftWarnings({ draft, contextSnapshot: baseContext });
    expect(out.find((w) => w.source === "checkCpaSanity")).toBeUndefined();
  });
});
