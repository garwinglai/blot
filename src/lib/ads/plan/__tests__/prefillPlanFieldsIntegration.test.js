/**
 * Phase 4 integration test — exercises the full intake → plan_data pipeline
 * as the real bulkIntakeController does, with NO mocks on the Phase 4 chain
 * (routeObjective, applyConstraintRegime, builders, resolveMetaSpecialCategories).
 *
 * This test is the contract between:
 *   - IntakeQuestionBlock answers (frontend)
 *   - bulkIntakeController options (Phase 3 audience IDs + Shopify cohort)
 *   - prefillPlanFields output (persisted to campaign_plans.plan_data)
 *
 * If any of the assertions below fail, the break is either in:
 *   - the v4.0 plan schema (src/lib/ads/plan/planDataSchema.js)
 *   - one of the objective builders (buildSalesPlan / buildLeadsPlan / buildAppPlan)
 *   - the constraint regime layer (applyConstraintRegime)
 *   - or prefillPlanFields' mapping of answers → builder inputs
 */

import { describe, it, expect } from "vitest";
import { prefillPlanFields } from "@/lib/ads/business/prefillPlanFields";
import { PLAN_VERSION, PLAN_VERSION_V5, FUNNEL_TAXONOMY_V5 } from "@/lib/ads/plan/planDataSchema";

// ──────────────────────────────────────────────────────────────────────────
// Shared fixtures — realistic intake payloads
// ──────────────────────────────────────────────────────────────────────────

const DTC_BRAND_KIT = {
  business_name: "Acme Candles",
  website_url: "https://acme.example",
  industry: "Beauty & Personal Care",  // STANDARD regime, product model
  target_audience: "Women 25-45 who burn candles daily",
  industry_benchmarks: {
    cpm_low_cents: 1000,
    cpm_high_cents: 2000,
    ctr_pct: 1.8,
    conversion_rate_pct: 1.6,
  },
};

const HOUSING_BRAND_KIT = {
  ...DTC_BRAND_KIT,
  business_name: "Acme Realty",
  industry: "Real Estate",  // triggers HOUSING special_ad_category
};

const SAAS_BRAND_KIT = {
  business_name: "Acme CRM",
  website_url: "https://acme-crm.example",
  industry: "SaaS & Software",
  target_audience: "Small business operators",
};

const BASE_SALES_ANSWERS = {
  objective: "OUTCOME_SALES",
  budget: { dailyCents: 50000, durationDays: 14 },  // $500/day for 14 days
  product_details: {
    products: [
      { id: "gid://shopify/Product/789", name: "Blackthorn Candle", url: "https://acme.example/products/blackthorn" },
    ],
  },
  // Brand-level AOV/margin (moved off the per-product step). Reflects actual
  // per-order revenue rather than unit price — bundle/cross-sell-aware.
  brand_economics: { aov_cents: 4500, margin_percent: 55, aov_source: "shopify_meta", margin_source: "manual" },
  geo: { country: "US", states: [] },
  products: {
    productName: "Blackthorn Candle",
    imageUrls: ["https://acme.example/img/blackthorn.jpg"],
    productGroups: [],
    imageStatus: { a: "ready", b: "ready" },
  },
  landing_page: { label: "https://acme.example/products/blackthorn" },
};

const PHASE_3_AUDIENCES = {
  past_customers_audience_id: "6000001",
  value_based_audience_id: "6000002",
  lookalike_audience_id: "6000003",
  lookalike_source: "value_based",
  lookalike_countries: ["US"],
  list_name: "Acme Customers",
};

const STRONG_COHORT = {
  size: 1450,
  repeat_rate: 0.34,
  avg_ltv_cents: 8200,
  match_count: null,  // null at plan-draft time — Meta match is async
};

// ──────────────────────────────────────────────────────────────────────────
// Happy path — DTC Sales, retention justified → 2 ad sets
// ──────────────────────────────────────────────────────────────────────────

describe("prefillPlanFields — v4.0 integration", () => {
  describe("happy path: DTC Sales with strong cohort", () => {
    const result = prefillPlanFields(BASE_SALES_ANSWERS, DTC_BRAND_KIT, {
      hasPixel: true,
      resolvedPixel: { id: "123456789", name: "Acme Pixel" },
      customerListAudiences: PHASE_3_AUDIENCES,
      cohortMetrics: STRONG_COHORT,
    });

    it("emits plan_version 5.0 (SALES + product → v5 eligible)", () => {
      expect(result.plan_version).toBe(PLAN_VERSION_V5);
      expect(result.built_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });

    it("persists objective + STANDARD constraint regime", () => {
      expect(result.objective).toBe("SALES");  // legacy blot-internal label
      expect(result.constraint_regime).toBe("STANDARD");
      expect(result.special_ad_categories).toEqual([]);
    });

    it("campaign spec is Advantage+ Sales with pixel + CBO bid strategy", () => {
      expect(result.campaign.objective).toBe("OUTCOME_SALES");
      expect(result.campaign.bid_strategy).toBe("LOWEST_COST_WITHOUT_CAP");
      expect(result.campaign.expected_advantage_state).toBe("ADVANTAGE_PLUS_SALES");
      expect(result.campaign.daily_budget_cents).toBe(50000);
      expect(result.campaign.promoted_object.pixel_id).toBe("123456789");
      expect(result.campaign.promoted_object.custom_event_type).toBe("PURCHASE");
    });

    it("produces 2 ad sets: prospecting + retention (retention justified)", () => {
      expect(result.ad_sets_v4).toHaveLength(2);
      const [prospecting, retention] = result.ad_sets_v4;
      expect(prospecting.role).toBe("prospecting");
      expect(retention.role).toBe("retention");
      expect(prospecting.budget_split_pct).toBe(75);
      expect(retention.budget_split_pct).toBe(25);
    });

    it("prospecting uses lookalike signal, excludes past customers, advantage_audience=1", () => {
      const [prospecting] = result.ad_sets_v4;
      expect(prospecting.targeting.targeting_automation.advantage_audience).toBe(1);
      expect(prospecting.targeting.custom_audiences).toHaveLength(1);
      expect(prospecting.targeting.custom_audiences[0].role).toBe("lookalike_1pct");
      expect(prospecting.targeting.custom_audiences[0].id).toBe("6000003");
      expect(prospecting.targeting.excluded_custom_audiences).toHaveLength(1);
      expect(prospecting.targeting.excluded_custom_audiences[0].role).toBe("past_customers");
    });

    it("retention directly targets past customers with advantage_audience=0", () => {
      const [, retention] = result.ad_sets_v4;
      expect(retention.targeting.targeting_automation.advantage_audience).toBe(0);
      expect(retention.targeting.custom_audiences[0].role).toBe("past_customers");
      expect(retention.targeting.custom_audiences[0].id).toBe("6000001");
      expect(retention.targeting.excluded_custom_audiences).toHaveLength(0);
    });

    it("ad sets default to age 18-65", () => {
      for (const s of result.ad_sets_v4) {
        expect(s.targeting.age_range).toEqual({ min: 18, max: 65 });
      }
    });

    it("economics carry target_cpa + projections", () => {
      // target_cpa = 4500 × 55% × 0.70 = 1732 (floor)
      expect(result.economics.target_cpa_cents).toBe(1732);
      expect(result.economics.contribution_buffer_pct).toBe(0.30);
      expect(result.economics.min_daily_budget_cents).toBeGreaterThan(0);
    });

    it("cohort.ad_set_count_decision explains why 2 ad sets", () => {
      expect(result.cohort).not.toBeNull();
      expect(result.cohort.size).toBe(1450);
      expect(result.cohort.ad_set_count_decision.count).toBe(2);
      expect(result.cohort.ad_set_count_decision.retention_eligible).toBe(true);
      expect(result.cohort.ad_set_count_decision.reason).toBe("retention_justified");
    });

    it("audit trail covers all major decisions", () => {
      const keys = result.audit.entries.map((e) => e.key);
      expect(keys).toContain("target_cpa_cents");
      expect(keys).toContain("optimization_event");
      expect(keys).toContain("ad_set_count");
      expect(keys).toContain("ads_per_ad_set");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // No cohort → prospecting only
  // ────────────────────────────────────────────────────────────────────────

  describe("no cohort: prospecting-only plan", () => {
    const result = prefillPlanFields(BASE_SALES_ANSWERS, DTC_BRAND_KIT, {
      hasPixel: true,
      resolvedPixel: { id: "123456789", name: "Acme Pixel" },
      customerListAudiences: null,
      cohortMetrics: null,
    });

    it("still emits plan_version 5.0", () => {
      expect(result.plan_version).toBe(PLAN_VERSION_V5);
    });

    it("produces a single prospecting ad set at 100% budget", () => {
      expect(result.ad_sets_v4).toHaveLength(1);
      expect(result.ad_sets_v4[0].role).toBe("prospecting");
      expect(result.ad_sets_v4[0].budget_split_pct).toBe(100);
    });

    it("empty custom audiences when no Phase 3 audiences provided", () => {
      expect(result.ad_sets_v4[0].targeting.custom_audiences).toEqual([]);
      expect(result.ad_sets_v4[0].targeting.excluded_custom_audiences).toEqual([]);
    });

    it("cohort is null (Shopify not connected or no orders)", () => {
      expect(result.cohort).toBeNull();
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // Small budget → retention blocked by budget floor
  // ────────────────────────────────────────────────────────────────────────

  describe("small budget: retention blocked by budget floor", () => {
    const result = prefillPlanFields(
      { ...BASE_SALES_ANSWERS, budget: { dailyCents: 5000, durationDays: 14 } },  // $50/day
      DTC_BRAND_KIT,
      {
        hasPixel: true,
        resolvedPixel: { id: "123456789", name: "Acme Pixel" },
        customerListAudiences: PHASE_3_AUDIENCES,
        cohortMetrics: STRONG_COHORT,
      },
    );

    it("drops to single prospecting ad set despite strong cohort", () => {
      expect(result.ad_sets_v4).toHaveLength(1);
      expect(result.ad_sets_v4[0].role).toBe("prospecting");
      expect(result.ad_sets_v4[0].budget_split_pct).toBe(100);
    });

    it("audit records budget_insufficient reason", () => {
      const entry = result.audit.entries.find((e) => e.key === "ad_set_count");
      expect(entry.reason_code).toBe("budget_insufficient");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // Special Ad Category regime (Real Estate → HOUSING)
  // ────────────────────────────────────────────────────────────────────────

  describe("SAC regime: Real Estate (HOUSING)", () => {
    const result = prefillPlanFields(BASE_SALES_ANSWERS, HOUSING_BRAND_KIT, {
      hasPixel: true,
      resolvedPixel: { id: "123456789", name: "Acme Pixel" },
      customerListAudiences: PHASE_3_AUDIENCES,
      cohortMetrics: STRONG_COHORT,
    });

    it("constraint_regime is SPECIAL_AD_CATEGORY", () => {
      expect(result.constraint_regime).toBe("SPECIAL_AD_CATEGORY");
      expect(result.special_ad_categories).toContain("HOUSING");
    });

    it("strips lookalike audiences from all ad sets (disallowed under SAC)", () => {
      for (const s of result.ad_sets_v4) {
        const lookalikes = s.targeting.custom_audiences.filter(
          (a) => a.role === "lookalike_1pct",
        );
        expect(lookalikes).toHaveLength(0);
      }
    });

    it("forces advantage_audience=1 on every ad set (including retention)", () => {
      for (const s of result.ad_sets_v4) {
        expect(s.targeting.targeting_automation.advantage_audience).toBe(1);
      }
    });

    it("retention still directly targets past customers (direct targeting allowed)", () => {
      // Under SAC, LOOKALIKES are disallowed but direct custom-audience targeting
      // is allowed. Retention's past-customer targeting must remain.
      if (result.ad_sets_v4.length === 2) {
        const retention = result.ad_sets_v4[1];
        expect(retention.targeting.custom_audiences).toHaveLength(1);
        expect(retention.targeting.custom_audiences[0].role).toBe("past_customers");
      }
    });

    it("audit records the SAC application with stripped lookalike count", () => {
      const entry = result.audit.entries.find((e) => e.key === "constraint_regime");
      expect(entry).toBeDefined();
      expect(entry.reason_code).toBe("special_ad_category_enforced");
      expect(entry.output.categories).toContain("HOUSING");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // Unsupported objective: Traffic / Awareness / Engagement
  // ────────────────────────────────────────────────────────────────────────

  describe("unsupported objective: v4 fragment omitted", () => {
    for (const obj of ["OUTCOME_TRAFFIC", "OUTCOME_AWARENESS", "OUTCOME_ENGAGEMENT"]) {
      it(`${obj} → plan_version is null (legacy fields only)`, () => {
        const result = prefillPlanFields(
          { ...BASE_SALES_ANSWERS, objective: obj },
          DTC_BRAND_KIT,
          {
            hasPixel: true,
            resolvedPixel: { id: "123456789", name: "Acme Pixel" },
            customerListAudiences: PHASE_3_AUDIENCES,
            cohortMetrics: STRONG_COHORT,
          },
        );
        expect(result.plan_version).toBeNull();
        expect(result.campaign).toBeNull();
        expect(result.ad_sets_v4).toBeNull();
        expect(result.economics).toBeNull();
        expect(result.cohort).toBeNull();
        expect(result.audit).toBeNull();
        // Legacy fields still populate so the old push path keeps working.
        expect(result.objective).toBeDefined();
        expect(result.budget_cents).toBe(50000);
      });
    }
  });

  // ────────────────────────────────────────────────────────────────────────
  // Leads objective (website variant — no page_id)
  // ────────────────────────────────────────────────────────────────────────

  describe("Leads objective (website conversion)", () => {
    const result = prefillPlanFields(
      { ...BASE_SALES_ANSWERS, objective: "OUTCOME_LEADS" },
      SAAS_BRAND_KIT,
      {
        hasPixel: true,
        resolvedPixel: { id: "123456789", name: "Acme Pixel" },
        customerListAudiences: null,
        cohortMetrics: null,
      },
    );

    it("emits v4 plan with Leads campaign state", () => {
      expect(result.plan_version).toBe(PLAN_VERSION);
      expect(result.campaign.objective).toBe("OUTCOME_LEADS");
      expect(result.campaign.expected_advantage_state).toBe("ADVANTAGE_PLUS_LEADS");
    });

    it("promoted_object carries pixel + LEAD event for website variant", () => {
      expect(result.campaign.promoted_object.pixel_id).toBe("123456789");
      expect(result.campaign.promoted_object.custom_event_type).toBe("LEAD");
      expect(result.campaign.promoted_object.page_id).toBeNull();
    });

    it("ad set optimization_event is LEAD", () => {
      expect(result.ad_sets_v4[0].optimization_event).toBe("LEAD");
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // App Promotion objective
  // ────────────────────────────────────────────────────────────────────────

  describe("App Promotion objective", () => {
    // Known gap: prefillPlanFields hardcodes `app: null` in its builder input
    // (see buildV4PlanFragment), so buildAppPlan throws "App plans require
    // application_id" today. Intake currently has no "which app" step —
    // adding that is Phase 4 App follow-up scope. buildAppPlan is unit-tested
    // in isolation in buildAppPlan.test.js.
    it.skip("emits v4 plan with App campaign state (needs intake → app config wiring)", () => {
      const result = prefillPlanFields(
        { ...BASE_SALES_ANSWERS, objective: "OUTCOME_APP_PROMOTION" },
        SAAS_BRAND_KIT,
        { hasPixel: false, customerListAudiences: null, cohortMetrics: null },
      );
      expect(result.plan_version).toBe(PLAN_VERSION);
      expect(result.campaign.objective).toBe("OUTCOME_APP_PROMOTION");
      expect(result.campaign.expected_advantage_state).toBe("ADVANTAGE_PLUS_APP");
    });

    it("throws today because intake doesn't plumb app config — documents the gap", () => {
      expect(() =>
        prefillPlanFields(
          { ...BASE_SALES_ANSWERS, objective: "OUTCOME_APP_PROMOTION" },
          SAAS_BRAND_KIT,
          { hasPixel: false, customerListAudiences: null, cohortMetrics: null },
        ),
      ).toThrow(/application_id/);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // Lifetime budget
  // ────────────────────────────────────────────────────────────────────────

  describe("lifetime budget", () => {
    const result = prefillPlanFields(
      {
        ...BASE_SALES_ANSWERS,
        budget: {
          budgetType: "lifetime",
          totalBudgetCents: 700000,  // $7000 over 14 days
          dailyCents: 50000,
          durationDays: 14,
        },
      },
      DTC_BRAND_KIT,
      {
        hasPixel: true,
        resolvedPixel: { id: "123456789", name: "Acme Pixel" },
        customerListAudiences: PHASE_3_AUDIENCES,
        cohortMetrics: STRONG_COHORT,
      },
    );

    it("routes lifetime budget to campaign.lifetime_budget_cents", () => {
      expect(result.campaign.lifetime_budget_cents).toBe(700000);
      expect(result.campaign.daily_budget_cents).toBeNull();
      expect(result.campaign.budget_period).toBe("lifetime");
    });

    it("schedule carries start + end dates", () => {
      expect(result.campaign.schedule.duration_days).toBe(14);
      expect(result.campaign.schedule.start_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(result.campaign.schedule.end_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // Legacy + v4 coexistence
  // ────────────────────────────────────────────────────────────────────────

  describe("legacy + v4 coexistence", () => {
    const result = prefillPlanFields(BASE_SALES_ANSWERS, DTC_BRAND_KIT, {
      hasPixel: true,
      resolvedPixel: { id: "123456789", name: "Acme Pixel" },
      customerListAudiences: PHASE_3_AUDIENCES,
      cohortMetrics: STRONG_COHORT,
    });

    it("keeps legacy fields alongside v4 shape", () => {
      // Legacy readers (pre-Phase 5 UI + pre-Phase 8 push) still work.
      expect(result.campaign_name).toBeDefined();
      expect(result.budget_cents).toBe(50000);
      expect(result.budget_period).toBe("daily");
      expect(result.audience_type).toBeDefined();
      expect(result.audience_config).toBeDefined();
      expect(result.predictions).toBeDefined();
    });

    it("legacy ad_sets slot is NOT populated by v4 (reserved for legacy shape)", () => {
      // The v4 ad sets live in ad_sets_v4; ad_sets (singular) is the legacy
      // slot. New consumers should branch on plan_version === "4.0" and read
      // ad_sets_v4. See planDataSchema.js for the coexistence rule.
      expect(result.ad_sets_v4).not.toBeNull();
      // legacy ad_sets may be undefined or a legacy-shape array, but it must
      // not collide with ad_sets_v4.
      expect(result.ad_sets_v4).not.toBe(result.ad_sets);
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // v5 shape — SALES + ecom_dtc (master doc Section 3)
  // ────────────────────────────────────────────────────────────────────────

  describe("v5 shape: SALES + ecom_dtc plan", () => {
    const result = prefillPlanFields(BASE_SALES_ANSWERS, DTC_BRAND_KIT, {
      hasPixel: true,
      resolvedPixel: { id: "123456789", name: "Acme Pixel" },
      customerListAudiences: PHASE_3_AUDIENCES,
      cohortMetrics: STRONG_COHORT,
    });

    it("upgrades plan_version to 5.0 and tags v5 metadata", () => {
      expect(result.plan_version).toBe(PLAN_VERSION_V5);
      expect(result.version).toBe(1);
      expect(result.business_model).toBe("ecom_dtc");
      expect(result.funnel_taxonomy_id).toBe(FUNNEL_TAXONOMY_V5);
    });

    it("populates the 5 v5 top-level snapshot keys", () => {
      expect(result.playbook_versions).toBeDefined();
      expect(result.playbook_versions.funnelTaxonomy).toBe("v1");
      expect(result.source_inputs_snapshot).toMatchObject({
        business_model: "ecom_dtc",
        pixel_id: "123456789",
      });
      expect(result.source_inputs_snapshot.snapshot_at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    });

    it("emits hypothesis with target_cpa_band, expected_funnel_bands, profitability_verdict", () => {
      expect(result.hypothesis.bet).toBe(""); // LLM merges in proposePlanDocument
      expect(result.hypothesis.target_cpa_band.point_estimate_cents).toBeGreaterThan(0);
      expect(Array.isArray(result.hypothesis.expected_funnel_bands)).toBe(true);
      expect(result.hypothesis.profitability_verdict.state).toMatch(/^(strong|tight|weak)$/);
      expect(result.hypothesis.expected_unit_economics).toMatchObject({
        aov_cents: expect.any(Number),
        margin_percent: expect.any(Number),
      });
    });

    it("test_structure locks Option A and matches master Section 3 thresholds", () => {
      expect(result.test_structure.structure_option).toBe("A_multi_ad_single_adset");
      expect(result.test_structure.angles_under_test).toEqual([]);
      expect(result.test_structure.hooks_under_test).toEqual([]);
      expect(result.test_structure.significance_thresholds.p_value_max).toBe(0.05);
    });

    it("audience.ad_sets reflects computeAdSetCount decision", () => {
      expect(Array.isArray(result.audience.ad_sets)).toBe(true);
      expect(result.audience.ad_sets.length).toBeGreaterThanOrEqual(1);
      expect(result.audience.ad_sets[0].role).toBe("prospecting");
    });

    it("declares all 11 master-Section-10 branch_points", () => {
      expect(result.branch_points).toHaveLength(11);
      const ids = result.branch_points.map((b) => b.branch_id);
      expect(ids).toContain("hook_failure");
      expect(ids).toContain("scale_signal");
      expect(ids).toContain("conflict");
    });

    it("ownership defaults match master Section 15 verbatim", () => {
      expect(result.ownership.blot_recommends_proactively).toContain("budget_scale_within_20pct");
      expect(result.ownership.user_initiates_only).toContain("change_offer");
    });

    it("restraint surfaces lookalike deferral", () => {
      const ids = result.restraint.map((r) => r.not_doing);
      expect(ids).toContain("lookalike_audience_experimentation");
    });

    it("v4 fields stay populated for backward compat", () => {
      expect(result.campaign).not.toBeNull();
      expect(result.ad_sets_v4).not.toBeNull();
      expect(result.economics).not.toBeNull();
      expect(result.audit).not.toBeNull();
    });
  });

  // ────────────────────────────────────────────────────────────────────────
  // v5 NOT eligible: LEADS + product, or SALES + saas/service stays v4
  // ────────────────────────────────────────────────────────────────────────

  describe("v5 NOT eligible: LEADS stays v4", () => {
    const result = prefillPlanFields(
      { ...BASE_SALES_ANSWERS, objective: "OUTCOME_LEADS" },
      DTC_BRAND_KIT,
      { hasPixel: true, resolvedPixel: { id: "123", name: "Pixel" }, customerListAudiences: null, cohortMetrics: null },
    );

    it("plan_version stays 4.0 and v5 fields are absent", () => {
      expect(result.plan_version).toBe(PLAN_VERSION);
      expect(result.hypothesis).toBeUndefined();
      expect(result.audience).toBeUndefined();
      expect(result.branch_points).toBeUndefined();
    });
  });
});
