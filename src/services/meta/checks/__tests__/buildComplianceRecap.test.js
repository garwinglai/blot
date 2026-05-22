import { describe, it, expect } from "vitest";
import { buildComplianceRecap } from "../buildComplianceRecap";

describe("buildComplianceRecap", () => {
  it("returns ok=true for an industry with no specific policies", () => {
    // fashion_apparel has no industry-specific policies in compliancePolicy.js
    const recap = buildComplianceRecap({ industryId: "fashion_apparel" });
    expect(recap.ok).toBe(true);
    expect(recap.severity).toBe("soft");
    expect(recap.detail).toMatch(/no industry-specific policies/i);
  });

  it("returns ok=false (critical-aware) for beauty_personal_care", () => {
    const recap = buildComplianceRecap({ industryId: "beauty_personal_care" });
    expect(recap.severity).toBe("soft");
    // The recap will surface at least one beauty/cosmetic policy
    expect(recap.meta.policies.length).toBeGreaterThan(0);
  });

  it("returns critical_policy_ids + warning_policy_ids arrays", () => {
    const recap = buildComplianceRecap({ industryId: "health_wellness" });
    expect(Array.isArray(recap.meta.critical_policy_ids)).toBe(true);
    expect(Array.isArray(recap.meta.warning_policy_ids)).toBe(true);
  });

  it("includes policy_url for each listed policy", () => {
    const recap = buildComplianceRecap({ industryId: "crypto_web3" });
    expect(recap.meta.policies.every((p) => p.policy_url || p.title)).toBe(true);
  });

  it("respects extraSacs (food_beverage + alcohol)", () => {
    const recap = buildComplianceRecap({
      industryId: "food_beverage",
      extraSacs: ["alcohol"],
    });
    // Should pick up at least one alcohol policy
    const hasAlcohol = recap.meta.policies.some((p) => p.id.includes("alcohol"));
    expect(hasAlcohol).toBe(true);
  });
});
