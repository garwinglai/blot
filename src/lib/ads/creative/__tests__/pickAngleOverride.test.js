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

  it("suggestedAngle not in recommended angles for objective → falls back", () => {
    // LEADS maps to "warm" funnel. Curiosity is cold-only — not recommended here.
    const plan = creativePlanFromPlaybook(baseDraft, { ad_guidance: {} }, {
      suggestedAngle: "curiosity",
    });
    expect(plan.angle_id).not.toBe("curiosity");
    expect(plan.angle_id).toBe("benefit");
  });

  it("angle_name reflects the overridden angle", () => {
    const plan = creativePlanFromPlaybook(baseDraft, { ad_guidance: {} }, {
      suggestedAngle: "social_proof",
    });
    expect(plan.angle_name).toBe("Social Proof");
  });
});
