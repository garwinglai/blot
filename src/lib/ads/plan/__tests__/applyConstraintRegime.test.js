import { describe, it, expect } from "vitest";
import { applyConstraintRegime } from "../applyConstraintRegime";

const MAKE_FRAGMENT = () => ({
  campaign: { name: "Test" },
  ad_sets: [
    {
      role: "prospecting",
      targeting: {
        geo_locations: { countries: ["US"] },
        custom_audiences: [
          { id: "6001", name: "LAL", role: "lookalike_1pct" },
        ],
        excluded_custom_audiences: [
          { id: "6002", name: "Past", role: "past_customers" },
        ],
        targeting_automation: { advantage_audience: 0 },  // intentionally wrong for SAC
        age_range: { min: 14, max: 80 },  // intentionally outside SAC bounds
      },
    },
  ],
  audit: { entries: [] },
});

describe("applyConstraintRegime", () => {
  describe("STANDARD regime", () => {
    it("is a no-op", () => {
      const input = MAKE_FRAGMENT();
      const out = applyConstraintRegime({ plan_fragment: input, regime: "STANDARD" });
      expect(out).toEqual(input);
    });
  });

  describe("SPECIAL_AD_CATEGORY regime", () => {
    it("strips lookalike audiences from custom_audiences", () => {
      const out = applyConstraintRegime({
        plan_fragment: MAKE_FRAGMENT(),
        regime: "SPECIAL_AD_CATEGORY",
        special_ad_categories: ["HOUSING"],
      });
      expect(out.ad_sets[0].targeting.custom_audiences).toEqual([]);
    });

    it("keeps past_customers in excluded_custom_audiences (exclusion is SAC-compliant)", () => {
      const out = applyConstraintRegime({
        plan_fragment: MAKE_FRAGMENT(),
        regime: "SPECIAL_AD_CATEGORY",
        special_ad_categories: ["HOUSING"],
      });
      expect(out.ad_sets[0].targeting.excluded_custom_audiences).toHaveLength(1);
      expect(out.ad_sets[0].targeting.excluded_custom_audiences[0].role).toBe("past_customers");
    });

    it("forces advantage_audience = 1", () => {
      const out = applyConstraintRegime({
        plan_fragment: MAKE_FRAGMENT(),
        regime: "SPECIAL_AD_CATEGORY",
        special_ad_categories: ["FINANCIAL_PRODUCTS_AND_SERVICES"],
      });
      expect(out.ad_sets[0].targeting.targeting_automation.advantage_audience).toBe(1);
    });

    it("clamps age_range to 18-65", () => {
      const out = applyConstraintRegime({
        plan_fragment: MAKE_FRAGMENT(),
        regime: "SPECIAL_AD_CATEGORY",
        special_ad_categories: ["EMPLOYMENT"],
      });
      expect(out.ad_sets[0].targeting.age_range).toEqual({ min: 18, max: 65 });
    });

    it("appends an audit entry explaining the constraint application", () => {
      const out = applyConstraintRegime({
        plan_fragment: MAKE_FRAGMENT(),
        regime: "SPECIAL_AD_CATEGORY",
        special_ad_categories: ["HOUSING"],
      });
      const entry = out.audit.entries.find((e) => e.key === "constraint_regime");
      expect(entry).toBeDefined();
      expect(entry.reason_code).toBe("special_ad_category_enforced");
      expect(entry.explanation.toLowerCase()).toContain("housing");
      expect(entry.explanation.toLowerCase()).toContain("lookalike");
    });

    it("does not mutate the original input (returns a new object)", () => {
      const input = MAKE_FRAGMENT();
      const before = JSON.parse(JSON.stringify(input));
      applyConstraintRegime({
        plan_fragment: input,
        regime: "SPECIAL_AD_CATEGORY",
        special_ad_categories: ["HOUSING"],
      });
      expect(input).toEqual(before);
    });

    it("throws when special_ad_categories is empty", () => {
      expect(() => applyConstraintRegime({
        plan_fragment: MAKE_FRAGMENT(),
        regime: "SPECIAL_AD_CATEGORY",
        special_ad_categories: [],
      })).toThrow(/non-empty special_ad_categories/);
    });
  });

  describe("unknown regime", () => {
    it("throws", () => {
      expect(() => applyConstraintRegime({
        plan_fragment: MAKE_FRAGMENT(),
        regime: "UNKNOWN",
      })).toThrow(/Unknown constraint regime/);
    });
  });
});
