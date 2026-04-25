import { describe, it, expect } from "vitest";
import { creativePlanFromPlaybook } from "../creativePlanFromPlaybook";

// LEADS maps to warm funnel — recommended angles include benefit (our default
// baseline) plus promo, social_proof, etc. SALES maps to hot and excludes
// benefit, so tests that assert benefit-as-default use LEADS.
const baseDraft = {
  objective: "OUTCOME_LEADS",
  campaign_name: "Test",
  ad_sets: [{ name: "Broad", targeting: {} }],
  budget_total_cents: 50000,
};

describe("creativePlanFromPlaybook pickAngle — Phase 4C override", () => {
  it("no suggestedAngle → falls back to brand-hint logic (benefit for neutral brand)", () => {
    const plan = creativePlanFromPlaybook(baseDraft, { ad_guidance: {} });
    expect(plan.angle_id).toBe("benefit");
  });

  it("brand hints offer + no suggestedAngle → picks promo", () => {
    const brandKit = { ad_guidance: { competitive_angle: "40% discount offer" } };
    const plan = creativePlanFromPlaybook(baseDraft, brandKit);
    expect(plan.angle_id).toBe("promo");
  });

  it("suggestedAngle=social_proof → override wins over default benefit", () => {
    const plan = creativePlanFromPlaybook(baseDraft, { ad_guidance: {} }, {
      suggestedAngle: "social_proof",
    });
    expect(plan.angle_id).toBe("social_proof");
  });

  it("suggestedAngle wins over brand-hint logic", () => {
    const brandKit = { ad_guidance: { competitive_angle: "40% discount offer" } }; // would normally → promo
    const plan = creativePlanFromPlaybook(baseDraft, brandKit, {
      suggestedAngle: "social_proof",
    });
    expect(plan.angle_id).toBe("social_proof");
  });

  it("suggestedAngle with invalid key → falls back to default logic", () => {
    const plan = creativePlanFromPlaybook(baseDraft, { ad_guidance: {} }, {
      suggestedAngle: "not_a_real_angle",
    });
    expect(plan.angle_id).toBe("benefit");
  });

  it("suggestedAngle off-funnel STILL wins — historical data beats funnel theory", () => {
    // Curiosity is cold-funnel only; LEADS maps to warm. Pre-4C logic would have
    // filtered this out. Phase 4C trusts user's actual product data over the
    // funnel mapping — if curiosity won for this product at LEADS objective,
    // use it. That's the whole point of the feedback loop.
    const plan = creativePlanFromPlaybook(baseDraft, { ad_guidance: {} }, {
      suggestedAngle: "curiosity",
    });
    expect(plan.angle_id).toBe("curiosity");
  });

  it("suggestedAngle on different-funnel objective (benefit at SALES/hot) still wins", () => {
    // SALES maps to hot funnel. Benefit is cold/warm. Historical data overrides.
    const salesDraft = { ...baseDraft, objective: "OUTCOME_SALES" };
    const plan = creativePlanFromPlaybook(salesDraft, { ad_guidance: {} }, {
      suggestedAngle: "benefit",
    });
    expect(plan.angle_id).toBe("benefit");
  });

  it("angle_name reflects the overridden angle", () => {
    const plan = creativePlanFromPlaybook(baseDraft, { ad_guidance: {} }, {
      suggestedAngle: "social_proof",
    });
    expect(plan.angle_name).toBe("Social Proof");
  });
});
