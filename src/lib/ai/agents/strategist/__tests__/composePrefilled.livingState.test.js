import { describe, it, expect } from "vitest";
import { composePrefilledFromWorkingDraft } from "../composePrefilled";

// Focused on the P7 living_state SEED wiring: composePrefilled must resolve the
// objective (from proposed_plan) + the break-even (from post-offer economics) and
// hand them to seedLivingState. The seed logic itself is covered in livingState.test.js.

function draft({ objective = "OUTCOME_SALES", offer = null } = {}) {
  return {
    user_inputs: {
      product_id_choice: "prod-1",
      budget_intent: { amount_cents: 5000, period: "daily", duration_days: 14 },
      ...(offer ? { offer } : {}),
    },
    blot_decisions: {
      proposed_plan: { campaigns: [{ objective, ad_sets: [] }] },
      budget_recommendation: null,
      decision_context: null,
    },
  };
}

const contextSnapshot = {
  business: {
    industry: "Skincare",
    products: [{ id: "prod-1", name: "Glow Serum", price_cents: 5000, aov_cents: 5000, margin_pct: 60 }],
  },
};

describe("composePrefilled — living_state seed (P7)", () => {
  it("seeds a conversion plan with a break-even watch-for from the resolved economics", () => {
    const out = composePrefilledFromWorkingDraft({ workingDraft: draft(), contextSnapshot });
    expect(out.living_state).toBeTruthy();
    expect(out.living_state.thesis_status).toBe("too_early");
    // aov 5000 × 60% = 3000¢ → "$30 break-even"
    expect(out.living_state.watching_for.some((w) => w.watch.includes("$30 break-even"))).toBe(true);
  });

  it("reflects the OFFER's margin hit in the seeded break-even (post-offer economics)", () => {
    // A 20-point margin discount drops effective margin 60 → 40, so break-even
    // falls from $30 to 5000 × 40% = $20.
    const out = composePrefilledFromWorkingDraft({
      workingDraft: draft({ offer: { type: "discount_percent", description: "20% off", margin_impact_pct_points: 20 } }),
      contextSnapshot,
    });
    expect(out.living_state.watching_for.some((w) => w.watch.includes("$20 break-even"))).toBe(true);
    expect(out.living_state.watching_for.some((w) => w.watch.includes("$30 break-even"))).toBe(false);
  });

  it("seeds an upper-funnel plan with a cost-per-result watch-for, not a break-even one", () => {
    const out = composePrefilledFromWorkingDraft({ workingDraft: draft({ objective: "OUTCOME_TRAFFIC" }), contextSnapshot });
    expect(out.living_state).toBeTruthy();
    const watches = out.living_state.watching_for.map((w) => w.watch).join(" | ");
    expect(watches).toMatch(/cost per result/i);
    expect(watches).not.toMatch(/break-even/i);
  });

  it("returns a null living_state when there is no proposed objective to ground", () => {
    const wd = draft();
    wd.blot_decisions.proposed_plan = null;
    const out = composePrefilledFromWorkingDraft({ workingDraft: wd, contextSnapshot });
    expect(out.living_state).toBeNull();
  });
});
