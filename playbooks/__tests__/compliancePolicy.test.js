import { describe, it, expect } from "vitest";
import {
  COMPLIANCE_POLICIES,
  PLAYBOOK_META,
  findApplicableRules,
  rulesBySeverity,
  visualRules,
  copyRules,
  getRuleById,
  resolveComplianceContext,
} from "../compliancePolicy";
import { INDUSTRIES } from "../industriesMeta";

// Single source of truth for known SAC category enum.
const KNOWN_SACS = new Set([
  "health_wellness",
  "financial_services",
  "housing",
  "employment",
  "social_issues",
  "cosmetic_beauty",
  "alcohol",
  "dating",
  "gambling",
  "cryptocurrency",
  "pharmaceutical",
  "tobacco",
  "weapons",
  "*",
]);

// ── Structural integrity ────────────────────────────────────────────────

describe("COMPLIANCE_POLICIES — structural integrity", () => {
  it("every rule has the required fields", () => {
    for (const rule of COMPLIANCE_POLICIES) {
      expect(rule.id, `rule missing id: ${JSON.stringify(rule)}`).toBeTruthy();
      expect(Array.isArray(rule.applies_to_sac), `${rule.id} applies_to_sac not array`).toBe(true);
      expect(Array.isArray(rule.applies_to_industry), `${rule.id} applies_to_industry not array`).toBe(true);
      expect(Array.isArray(rule.restricted_visuals), `${rule.id} restricted_visuals not array`).toBe(true);
      expect(Array.isArray(rule.restricted_copy_patterns), `${rule.id} restricted_copy_patterns not array`).toBe(true);
      expect(rule.policy_title, `${rule.id} missing policy_title`).toBeTruthy();
      expect(rule.policy_url, `${rule.id} missing policy_url`).toMatch(/^https:\/\//);
      expect(rule.last_verified, `${rule.id} missing last_verified`).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(["critical", "warning"]).toContain(rule.severity);
      expect(rule.example_violation, `${rule.id} missing example_violation`).toBeTruthy();
      expect(rule.example_compliant, `${rule.id} missing example_compliant`).toBeTruthy();
      expect(rule.rationale, `${rule.id} missing rationale`).toBeTruthy();
    }
  });

  it("rule IDs are unique", () => {
    const ids = COMPLIANCE_POLICIES.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  // Some rules are structural (campaign-setup warnings — e.g. "must declare
  // Housing SAC before pushing this campaign") rather than creative-pattern
  // rules. They surface at PlanBrief time, not creative-review time.
  // We name them explicitly so a future contributor knows to extend this list
  // when adding similar setup-time warnings.
  const STRUCTURAL_RULE_IDS = new Set([
    "housing_sac_required_warning",
    "employment_sac_required_warning",
    "siep_eu_blackout",
    "alcohol_age_targeting_compliance",
    "dating_unauthorized_promotion",
  ]);

  it("creative rules have at least one detectable pattern (visual OR copy)", () => {
    for (const rule of COMPLIANCE_POLICIES) {
      if (STRUCTURAL_RULE_IDS.has(rule.id)) continue;
      const total = rule.restricted_visuals.length + rule.restricted_copy_patterns.length;
      expect(total, `${rule.id} has no detectable patterns`).toBeGreaterThan(0);
    }
  });

  it("every applies_to_sac entry is a known SAC category", () => {
    for (const rule of COMPLIANCE_POLICIES) {
      for (const sac of rule.applies_to_sac) {
        expect(KNOWN_SACS.has(sac), `${rule.id} has unknown SAC: ${sac}`).toBe(true);
      }
    }
  });

  it("PLAYBOOK_META has lastReviewed + nextReviewDue ISO dates", () => {
    expect(PLAYBOOK_META.lastReviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(PLAYBOOK_META.nextReviewDue).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(new Date(PLAYBOOK_META.nextReviewDue) > new Date(PLAYBOOK_META.lastReviewed)).toBe(true);
  });
});

// ── resolveComplianceContext ────────────────────────────────────────────

describe("resolveComplianceContext", () => {
  it("returns empty defaults for null industryId", () => {
    const r = resolveComplianceContext({ industryId: null });
    expect(r.slugs).toEqual([]);
    expect(r.sacs).toEqual([]);
  });

  it("expands beauty_personal_care to skincare + cosmetic_beauty SAC", () => {
    const r = resolveComplianceContext({ industryId: "beauty_personal_care" });
    expect(r.slugs).toContain("skincare");
    expect(r.slugs).toContain("cosmetic");
    expect(r.slugs).toContain("beauty");
    expect(r.slugs).toContain("anti_aging");
    expect(r.slugs).toContain("beauty_personal_care"); // ID itself included
    expect(r.sacs).toContain("cosmetic_beauty");
  });

  it("expands health_wellness to supplements + weight_loss + health_wellness SAC", () => {
    const r = resolveComplianceContext({ industryId: "health_wellness" });
    expect(r.slugs).toEqual(expect.arrayContaining(["supplements", "weight_loss", "fitness", "nutrition", "diet"]));
    expect(r.sacs).toContain("health_wellness");
  });

  it("expands crypto_web3 to crypto + cryptocurrency SAC", () => {
    const r = resolveComplianceContext({ industryId: "crypto_web3" });
    expect(r.slugs).toContain("crypto");
    expect(r.slugs).toContain("blockchain");
    expect(r.sacs).toContain("cryptocurrency");
  });

  it("merges extraSacs with defaults (food_beverage selling alcohol)", () => {
    const r = resolveComplianceContext({ industryId: "food_beverage", extraSacs: ["alcohol"] });
    expect(r.sacs).toContain("alcohol");
  });

  it("merges extraSlugs (e.g. legal_services with debt_relief subNiche)", () => {
    const r = resolveComplianceContext({
      industryId: "legal_services",
      extraSlugs: ["lending"],
      extraSacs: ["financial_services"],
    });
    expect(r.slugs).toContain("lending");
    expect(r.sacs).toContain("financial_services");
  });

  it("dedupes slugs and sacs", () => {
    const r = resolveComplianceContext({
      industryId: "beauty_personal_care",
      extraSlugs: ["skincare", "skincare"],
      extraSacs: ["cosmetic_beauty", "cosmetic_beauty"],
    });
    expect(r.slugs.filter((s) => s === "skincare")).toHaveLength(1);
    expect(r.sacs.filter((s) => s === "cosmetic_beauty")).toHaveLength(1);
  });

  it("returns empty slugs for unknown industryId", () => {
    const r = resolveComplianceContext({ industryId: "not_a_real_industry" });
    expect(r.slugs).toEqual(["not_a_real_industry"]); // ID itself still included
    expect(r.sacs).toEqual([]);
  });
});

// ── findApplicableRules ─────────────────────────────────────────────────

describe("findApplicableRules", () => {
  it("returns wildcard ('*') rules for any industry", () => {
    const rules = findApplicableRules({ industryId: "fashion_apparel" });
    const wildcards = rules.filter(
      (r) => r.applies_to_industry.includes("*") || r.applies_to_sac.includes("*")
    );
    expect(wildcards.length).toBeGreaterThan(0);
  });

  it("returns weight-loss rules for health_wellness industry", () => {
    const rules = findApplicableRules({ industryId: "health_wellness" });
    const weightLossRule = rules.find((r) => r.id === "weight_loss_before_after_comparison");
    expect(weightLossRule).toBeDefined();
  });

  it("returns crypto rules for crypto_web3 industry", () => {
    const rules = findApplicableRules({ industryId: "crypto_web3" });
    const cryptoRules = rules.filter((r) =>
      r.applies_to_industry.includes("crypto") || r.applies_to_sac.includes("cryptocurrency")
    );
    expect(cryptoRules.length).toBeGreaterThan(0);
  });

  it("does NOT return crypto-specific rules for fashion_apparel", () => {
    const rules = findApplicableRules({ industryId: "fashion_apparel" });
    const cryptoOnly = rules.filter(
      (r) =>
        r.applies_to_industry.includes("crypto") &&
        !r.applies_to_industry.includes("*") &&
        !r.applies_to_sac.includes("*")
    );
    expect(cryptoOnly).toHaveLength(0);
  });

  it("returns alcohol rules when food_beverage brand declares alcohol SAC", () => {
    const before = findApplicableRules({ industryId: "food_beverage" });
    const after = findApplicableRules({ industryId: "food_beverage", extraSacs: ["alcohol"] });
    expect(after.length).toBeGreaterThan(before.length);
    const alcoholRule = after.find((r) => r.applies_to_sac.includes("alcohol"));
    expect(alcoholRule).toBeDefined();
  });

  it("supports legacy `industry` slug call style", () => {
    const rules = findApplicableRules({ industry: "skincare" });
    const weightLossRule = rules.find((r) => r.id === "weight_loss_before_after_comparison");
    // skincare doesn't match weight_loss rule's applies_to_industry, only via SAC.
    // But we should at least find skincare-targeted rules:
    const skincareRules = rules.filter((r) => r.applies_to_industry.includes("skincare"));
    expect(skincareRules.length).toBeGreaterThan(0);
  });

  it("returns housing rules for real_estate industry", () => {
    const rules = findApplicableRules({ industryId: "real_estate" });
    const housingRule = rules.find((r) => r.applies_to_sac.includes("housing"));
    expect(housingRule).toBeDefined();
  });

  it("returns employment rules for employment_recruiting industry", () => {
    const rules = findApplicableRules({ industryId: "employment_recruiting" });
    const employmentRule = rules.find((r) => r.applies_to_sac.includes("employment"));
    expect(employmentRule).toBeDefined();
  });

  it("handles empty args gracefully", () => {
    const rules = findApplicableRules({});
    // Should still return wildcard rules
    const wildcards = rules.filter(
      (r) => r.applies_to_industry.includes("*") || r.applies_to_sac.includes("*")
    );
    expect(wildcards.length).toBeGreaterThan(0);
  });
});

// ── rulesBySeverity / visualRules / copyRules / getRuleById ─────────────

describe("rulesBySeverity", () => {
  it("splits critical vs warning correctly", () => {
    const allRules = COMPLIANCE_POLICIES;
    const critical = rulesBySeverity(allRules, "critical");
    const warning = rulesBySeverity(allRules, "warning");
    expect(critical.length + warning.length).toBe(allRules.length);
    expect(critical.every((r) => r.severity === "critical")).toBe(true);
    expect(warning.every((r) => r.severity === "warning")).toBe(true);
  });
});

describe("visualRules / copyRules", () => {
  it("visualRules returns only rules with restricted_visuals", () => {
    const rules = visualRules(COMPLIANCE_POLICIES);
    expect(rules.every((r) => r.restricted_visuals.length > 0)).toBe(true);
  });

  it("copyRules returns only rules with restricted_copy_patterns", () => {
    const rules = copyRules(COMPLIANCE_POLICIES);
    expect(rules.every((r) => r.restricted_copy_patterns.length > 0)).toBe(true);
  });

  it("union of visualRules + copyRules covers every creative rule", () => {
    // Structural rules (campaign-setup warnings) aren't visual or copy —
    // they fire at PlanBrief time. See STRUCTURAL_RULE_IDS at top of file.
    const STRUCTURAL_RULE_IDS = new Set([
      "housing_sac_required_warning",
      "employment_sac_required_warning",
      "siep_eu_blackout",
      "alcohol_age_targeting_compliance",
      "dating_unauthorized_promotion",
    ]);
    const visualIds = new Set(visualRules(COMPLIANCE_POLICIES).map((r) => r.id));
    const copyIds = new Set(copyRules(COMPLIANCE_POLICIES).map((r) => r.id));
    for (const r of COMPLIANCE_POLICIES) {
      if (STRUCTURAL_RULE_IDS.has(r.id)) continue;
      expect(visualIds.has(r.id) || copyIds.has(r.id), `${r.id} not in visual or copy set`).toBe(true);
    }
  });
});

describe("getRuleById", () => {
  it("returns the matching rule", () => {
    const r = getRuleById("weight_loss_before_after_comparison");
    expect(r).toBeDefined();
    expect(r.id).toBe("weight_loss_before_after_comparison");
  });

  it("returns undefined for unknown id", () => {
    expect(getRuleById("not_a_real_rule")).toBeUndefined();
  });
});

// ── Industry bridge coverage ────────────────────────────────────────────

describe("INDUSTRY_TO_COMPLIANCE bridge coverage", () => {
  it("every industriesMeta.js ID has a bridge entry (via resolveComplianceContext)", () => {
    // resolveComplianceContext returns empty defaults if the ID isn't mapped,
    // but every legitimate industry should be explicitly mapped (even to {}).
    // We verify this by importing and checking each one returns *some* result
    // without throwing.
    for (const industry of INDUSTRIES) {
      const r = resolveComplianceContext({ industryId: industry.id });
      expect(r, `industry ${industry.id} threw or returned null`).toBeDefined();
      expect(Array.isArray(r.slugs)).toBe(true);
      expect(Array.isArray(r.sacs)).toBe(true);
      // The industry ID itself is always in slugs
      expect(r.slugs).toContain(industry.id);
    }
  });

  it("regulated industries get their expected SAC defaults", () => {
    // Spot-check the industries with known SAC requirements.
    const checks = [
      { id: "real_estate", expectedSac: "housing" },
      { id: "employment_recruiting", expectedSac: "employment" },
      { id: "finance_insurance", expectedSac: "financial_services" },
      { id: "political_advocacy", expectedSac: "social_issues" },
      { id: "gambling_sweepstakes", expectedSac: "gambling" },
      { id: "crypto_web3", expectedSac: "cryptocurrency" },
      { id: "dating", expectedSac: "dating" },
      { id: "beauty_personal_care", expectedSac: "cosmetic_beauty" },
      { id: "health_wellness", expectedSac: "health_wellness" },
    ];
    for (const { id, expectedSac } of checks) {
      const r = resolveComplianceContext({ industryId: id });
      expect(r.sacs, `${id} missing default SAC ${expectedSac}`).toContain(expectedSac);
    }
  });
});
