import { describe, it, expect } from "vitest";
import {
  buildV4ViewModel,
  buildV5ViewModel,
  isV4Plan,
  isV5Plan,
  getAuditEntry,
  getAdSetByRole,
} from "./planViewModel";

function makeV4Plan(overrides = {}) {
  return {
    plan_version: "4.0",
    built_at: "2026-04-23T18:42:00.000Z",
    objective: "OUTCOME_SALES",
    constraint_regime: "STANDARD",
    special_ad_categories: [],
    campaign: {
      name: "Acme Candles — Winter Collection",
      objective: "OUTCOME_SALES",
      buying_type: "AUCTION",
      bid_strategy: "LOWEST_COST_WITHOUT_CAP",
      budget_period: "daily",
      daily_budget_cents: 50000,
      lifetime_budget_cents: null,
      schedule: { start_date: "2026-04-25", end_date: "2026-05-09", duration_days: 14 },
      expected_advantage_state: "ADVANTAGE_PLUS_SALES",
      promoted_object: { pixel_id: "123", custom_event_type: "PURCHASE" },
    },
    ad_sets_v4: [
      {
        role: "prospecting",
        name: "Prospecting — US",
        budget_split_pct: 75,
        ads_per_ad_set: 25,
        targeting: { age_range: { min: 18, max: 65 } },
      },
      {
        role: "retention",
        name: "Retention — Past Customers",
        budget_split_pct: 25,
        ads_per_ad_set: 15,
        targeting: { age_range: { min: 18, max: 65 } },
      },
    ],
    economics: {
      aov_cents: 4500,
      margin_percent: 55,
      target_cpa_cents: 1733,
      min_daily_budget_cents: 12378,
      projected_weekly_conversions: 202,
      expected_cpa_cents: 1900,
      contribution_buffer_pct: 0.30,
    },
    cohort: {
      size: 1450,
      repeat_rate: 0.34,
      avg_ltv_cents: 8200,
      product_repeat_rate: 0.12,
      product_aov_cents: 4500,
      product_repeat_interval_days: 45,
      match_count: null,
      ad_set_count_decision: { count: 2, retention_eligible: true, reason: "retention_justified" },
    },
    product: {
      product_id: "gid://shopify/Product/789",
      name: "Blackthorn Candle",
      price_cents: 4500,
      margin_percent: 55,
      image_url: "https://example.com/img.jpg",
      landing_page_url: "https://acme.com/products/blackthorn",
    },
    audit: {
      entries: [
        { key: "objective", inputs: {}, output: "OUTCOME_SALES", reason_code: "sales_with_pixel", explanation: "Sales with pixel." },
        { key: "ad_set_count", inputs: {}, output: { count: 2 }, reason_code: "retention_justified", explanation: "Retention justified." },
      ],
    },
    ...overrides,
  };
}

describe("isV4Plan", () => {
  it("returns true for plan_version 4.0", () => {
    expect(isV4Plan({ plan_version: "4.0" })).toBe(true);
  });

  it("returns true for plan_version 5.0 (v5 carries v4 fragment additively)", () => {
    expect(isV4Plan({ plan_version: "5.0" })).toBe(true);
  });

  it("returns false when plan_version missing", () => {
    expect(isV4Plan({})).toBe(false);
    expect(isV4Plan(null)).toBe(false);
    expect(isV4Plan(undefined)).toBe(false);
  });

  it("returns false for legacy plans", () => {
    expect(isV4Plan({ plan_version: null })).toBe(false);
    expect(isV4Plan({ plan_version: "3.5" })).toBe(false);
  });
});

describe("getAuditEntry", () => {
  it("finds an audit entry by key", () => {
    const pd = makeV4Plan();
    const entry = getAuditEntry(pd, "ad_set_count");
    expect(entry?.reason_code).toBe("retention_justified");
  });

  it("returns null when key not found", () => {
    expect(getAuditEntry(makeV4Plan(), "nonexistent")).toBeNull();
  });

  it("returns null when audit absent", () => {
    expect(getAuditEntry({}, "ad_set_count")).toBeNull();
    expect(getAuditEntry(null, "ad_set_count")).toBeNull();
  });
});

describe("getAdSetByRole", () => {
  it("finds prospecting ad set", () => {
    const adSet = getAdSetByRole(makeV4Plan(), "prospecting");
    expect(adSet?.budget_split_pct).toBe(75);
  });

  it("finds retention ad set", () => {
    const adSet = getAdSetByRole(makeV4Plan(), "retention");
    expect(adSet?.budget_split_pct).toBe(25);
  });

  it("returns null when role missing", () => {
    const pd = makeV4Plan({
      ad_sets_v4: [{ role: "prospecting", name: "P", budget_split_pct: 100 }],
    });
    expect(getAdSetByRole(pd, "retention")).toBeNull();
  });

  it("returns null when ad_sets_v4 absent", () => {
    expect(getAdSetByRole({}, "prospecting")).toBeNull();
  });
});

describe("buildV4ViewModel", () => {
  it("returns null for non-v4 plans", () => {
    expect(buildV4ViewModel({ campaign_name: "legacy" })).toBeNull();
    expect(buildV4ViewModel(null)).toBeNull();
  });

  it("maps top-level fields", () => {
    const vm = buildV4ViewModel(makeV4Plan());
    expect(vm.planVersion).toBe("4.0");
    expect(vm.objective).toBe("OUTCOME_SALES");
    expect(vm.constraintRegime).toBe("STANDARD");
    expect(vm.isSpecialAdCategory).toBe(false);
    expect(vm.specialAdCategories).toEqual([]);
  });

  it("maps the campaign block", () => {
    const vm = buildV4ViewModel(makeV4Plan());
    expect(vm.campaign.name).toBe("Acme Candles — Winter Collection");
    expect(vm.campaign.dailyBudgetCents).toBe(50000);
    expect(vm.campaign.advantageState).toBe("ADVANTAGE_PLUS_SALES");
    expect(vm.campaign.budgetPeriod).toBe("daily");
  });

  it("derives daily / total spend / duration from campaign", () => {
    const vm = buildV4ViewModel(makeV4Plan());
    expect(vm.dailyCents).toBe(50000);
    expect(vm.durationDays).toBe(14);
    expect(vm.totalSpendCents).toBe(700000);
  });

  it("derives daily cents from lifetime + duration when daily not set", () => {
    const vm = buildV4ViewModel(
      makeV4Plan({
        campaign: {
          ...makeV4Plan().campaign,
          daily_budget_cents: null,
          lifetime_budget_cents: 700000,
          budget_period: "lifetime",
        },
      })
    );
    expect(vm.dailyCents).toBe(50000);
    expect(vm.totalSpendCents).toBe(700000);
  });

  it("returns null derived spend when neither daily nor lifetime present", () => {
    const vm = buildV4ViewModel(
      makeV4Plan({
        campaign: {
          ...makeV4Plan().campaign,
          daily_budget_cents: null,
          lifetime_budget_cents: null,
        },
      })
    );
    expect(vm.dailyCents).toBeNull();
    expect(vm.totalSpendCents).toBeNull();
  });

  it("splits ad sets into prospecting + retention", () => {
    const vm = buildV4ViewModel(makeV4Plan());
    expect(vm.adSetCount).toBe(2);
    expect(vm.retentionEnabled).toBe(true);
    expect(vm.prospecting?.budget_split_pct).toBe(75);
    expect(vm.retention?.budget_split_pct).toBe(25);
  });

  it("flags retentionEnabled false when only prospecting present", () => {
    const vm = buildV4ViewModel(
      makeV4Plan({
        ad_sets_v4: [
          { role: "prospecting", name: "P", budget_split_pct: 100, ads_per_ad_set: 25 },
        ],
      })
    );
    expect(vm.adSetCount).toBe(1);
    expect(vm.retentionEnabled).toBe(false);
    expect(vm.retention).toBeNull();
  });

  it("camel-cases economics", () => {
    const vm = buildV4ViewModel(makeV4Plan());
    expect(vm.economics.targetCpaCents).toBe(1733);
    expect(vm.economics.projectedWeeklyConversions).toBe(202);
    expect(vm.economics.expectedCpaCents).toBe(1900);
    expect(vm.economics.contributionBufferPct).toBe(0.30);
  });

  it("camel-cases cohort + preserves ad_set_count_decision", () => {
    const vm = buildV4ViewModel(makeV4Plan());
    expect(vm.cohort.size).toBe(1450);
    expect(vm.cohort.repeatRate).toBe(0.34);
    expect(vm.cohort.adSetCountDecision.reason).toBe("retention_justified");
    expect(vm.cohort.matchCount).toBeNull();
  });

  it("flags isSpecialAdCategory under SAC regime", () => {
    const vm = buildV4ViewModel(
      makeV4Plan({ constraint_regime: "SPECIAL_AD_CATEGORY", special_ad_categories: ["HOUSING"] })
    );
    expect(vm.isSpecialAdCategory).toBe(true);
    expect(vm.specialAdCategories).toEqual(["HOUSING"]);
  });

  it("exposes audit entries as a flat array", () => {
    const vm = buildV4ViewModel(makeV4Plan());
    expect(vm.audit).toHaveLength(2);
    expect(vm.audit[0].key).toBe("objective");
  });

  it("formats scheduleLabel for daily-with-end plans", () => {
    const vm = buildV4ViewModel(makeV4Plan());
    expect(vm.scheduleLabel).toBe("14-day plan · $500/day");
  });

  it("formats scheduleLabel for ongoing daily plans (no end date)", () => {
    const vm = buildV4ViewModel(
      makeV4Plan({
        campaign: {
          ...makeV4Plan().campaign,
          schedule: { start_date: "2026-04-25", end_date: null, duration_days: null },
        },
      })
    );
    expect(vm.scheduleLabel).toBe("$500/day, runs until you pause");
  });

  it("formats scheduleLabel for lifetime budget without daily breakdown", () => {
    const vm = buildV4ViewModel(
      makeV4Plan({
        campaign: {
          ...makeV4Plan().campaign,
          daily_budget_cents: null,
          lifetime_budget_cents: 700000,
          budget_period: "lifetime",
        },
      })
    );
    // Daily-derived path takes precedence when duration is set, so this still
    // resolves into the daily form via deriveDailyCents. Keep the assertion in
    // sync with that behavior.
    expect(vm.scheduleLabel).toBe("14-day plan · $500/day");
  });

  it("handles partial v4 plans without crashing", () => {
    const vm = buildV4ViewModel({ plan_version: "4.0" });
    expect(vm).not.toBeNull();
    expect(vm.campaign.name).toBeNull();
    expect(vm.adSets).toEqual([]);
    expect(vm.adSetCount).toBe(0);
    expect(vm.economics.targetCpaCents).toBeNull();
    expect(vm.cohort.size).toBeNull();
    expect(vm.audit).toEqual([]);
  });
});

// ── v5 view-model ─────────────────────────────────────────────────────

const BRANCH_IDS = [
  "input_drift", "observability_failure", "delivery_failure",
  "hook_failure", "click_failure", "lp_failure", "atc_failure",
  "checkout_friction", "scale_signal", "kill_signal", "conflict",
];

function makeV5Plan(overrides = {}) {
  const v4 = (typeof makeV4Plan === "function" ? null : null) || {};
  return {
    plan_version: "5.0",
    version: 1,
    objective: "OUTCOME_SALES",
    business_model: "ecom_dtc",
    funnel_taxonomy_id: "ecom_dtc_v1",
    constraint_regime: "STANDARD",
    playbook_versions: {
      funnelTaxonomy: "v1", diagnosticTree: "v1", killScale: "v1",
      fatigue: "v1", profitability: "v3", benchmarks_data: "2026-04-29",
    },
    source_inputs_snapshot: {
      industry: "Beauty & Skincare", sub_niche: null, business_model: "ecom_dtc",
      aov_cents: 4500, margin_percent: 55, pixel_id: "123",
      geo: { countries: ["US"], states: [] }, snapshot_at: "2026-04-30T00:00:00.000Z",
    },
    hypothesis: {
      bet: "Win on hook + creative variety against incumbent prestige brands.",
      target_cpa_band: { low_cents: 1500, high_cents: 2200, point_estimate_cents: 1733, source: { layer: "L5", layer_name: "industry_objective", attribution_text: "Industry baseline (Triple Whale 2025)", evidence_link: null }, confidence: "moderate", data_volume: { campaigns: 0, events: 0 } },
      expected_funnel_bands: [
        { stage: "impression", low_pct: null, high_pct: null, source: { layer: "L5", layer_name: "industry_objective", attribution_text: "ind", evidence_link: null }, confidence: "moderate", data_volume: {}, requires: [] },
        { stage: "hook", low_pct: 25, high_pct: 32, source: { layer: "L5", layer_name: "industry_objective", attribution_text: "ind", evidence_link: null }, confidence: "moderate", data_volume: {}, requires: [] },
        { stage: "click", low_pct: 0.9, high_pct: 1.4, source: { layer: "L5", layer_name: "industry_objective", attribution_text: "ind", evidence_link: null }, confidence: "moderate", data_volume: {}, requires: [] },
        { stage: "lpv", low_pct: 75, high_pct: 88, source: { layer: "L5", layer_name: "industry_objective", attribution_text: "ind", evidence_link: null }, confidence: "moderate", data_volume: {}, requires: ["pixel_installed", "pixel_emq_pageview_>=4"] },
        { stage: "atc", low_pct: 6, high_pct: 12, source: { layer: "L5", layer_name: "industry_objective", attribution_text: "ind", evidence_link: null }, confidence: "moderate", data_volume: {}, requires: ["pixel", "shopify_or_woo", "pixel_emq_atc_>=5"] },
        { stage: "purchase", low_pct: 18, high_pct: 32, source: { layer: "L5", layer_name: "industry_objective", attribution_text: "ind", evidence_link: null }, confidence: "moderate", data_volume: {}, requires: ["pixel", "pixel_emq_purchase_>=6"] },
      ],
      profitability_verdict: { state: "tight", expected_roas: 1.7, break_even_roas: 1.82, gap_pct: -0.07, reasoning: "Slim margin; hook/CVR upside required.", alternatives: [] },
      expected_unit_economics: { aov_cents: 4500, margin_percent: 55, gross_per_sale_cents: 2475, target_cpa_cents: 1733, expected_profit_per_sale_cents: 742, ltv_cents: null, ltv_to_cac_ratio: null, cohort_data_available: false },
    },
    test_structure: {
      structure_option: "A_multi_ad_single_adset",
      campaign_count: 1, ad_set_count: 1, ad_count: 8,
      angles_planned: 4, angles_under_test: [], hooks_under_test: [],
      significance_thresholds: { p_value_max: 0.05, min_outperformance_pct: 15, min_impressions_per_variant: 500, min_conversions_per_variant: 25 },
      minimum_data_window: { min_days_before_evaluation: 3, force_decision_at_day: 5, min_events_for_winner_call: 25 },
    },
    audience: {
      ad_sets: [
        { ad_set_id_local: "ps-1", role: "prospecting", budget_split_pct: 100, expected_funnel_bands: [], targeting: { geo: { countries: ["US"] }, age_range: { min: 18, max: 65 }, advantage_plus_audience: true, lookalike_signal: { enabled: true, from: "past_customers", size_pct: 1 }, exclusions: ["past_customers"] }, optimization_event: "PURCHASE", optimization_event_source: "computeOptimizationEventCascade" },
      ],
    },
    branch_points: BRANCH_IDS.map((id) => ({ branch_id: id, trigger_rule: "", playbook_ref: `diagnosticTree.${id}@v1`, alternatives: [], deterministic_diagnostics: [], user_action: "" })),
    ownership: {
      blot_recommends_proactively: ["budget_scale_within_20pct", "add_creative_to_existing_adset", "pause_underperforming_ad", "regenerate_plan_on_input_drift"],
      user_initiates_only: ["change_offer", "edit_audience", "change_landing_page", "raise_price", "raise_margin", "budget_change_over_20pct"],
    },
    restraint: [
      { not_doing: "parallel_ad_set_angle_testing", reason: "Daily budget below 3× learning floor.", revisit_at: { metric: "daily_budget_cents", threshold: 30000 } },
      { not_doing: "lal_experimentation", reason: "Deferred to v1.1.", revisit_at: {} },
    ],
    ...v4,
    ...overrides,
  };
}

describe("isV5Plan", () => {
  it("returns true for plan_version 5.0", () => {
    expect(isV5Plan({ plan_version: "5.0" })).toBe(true);
  });
  it("returns false for v4 / missing / null", () => {
    expect(isV5Plan({ plan_version: "4.0" })).toBe(false);
    expect(isV5Plan({})).toBe(false);
    expect(isV5Plan(null)).toBe(false);
  });
});

describe("buildV5ViewModel", () => {
  it("returns null for non-v5 plans", () => {
    expect(buildV5ViewModel({ plan_version: "4.0" })).toBeNull();
    expect(buildV5ViewModel(null)).toBeNull();
    expect(buildV5ViewModel({})).toBeNull();
  });

  it("maps top-level v5 fields", () => {
    const vm = buildV5ViewModel(makeV5Plan());
    expect(vm.planVersion).toBe("5.0");
    expect(vm.version).toBe(1);
    expect(vm.objective).toBe("OUTCOME_SALES");
    expect(vm.businessModel).toBe("ecom_dtc");
    expect(vm.funnelTaxonomyId).toBe("ecom_dtc_v1");
    expect(vm.constraintRegime).toBe("STANDARD");
    expect(vm.isSpecialAdCategory).toBe(false);
  });

  it("flags isSpecialAdCategory under SAC regime", () => {
    const vm = buildV5ViewModel(makeV5Plan({ constraint_regime: "SPECIAL_AD_CATEGORY" }));
    expect(vm.isSpecialAdCategory).toBe(true);
  });

  it("exposes hypothesis, test_structure, audienceAdSets, branchPoints", () => {
    const vm = buildV5ViewModel(makeV5Plan());
    expect(vm.hypothesis.bet).toMatch(/incumbent/);
    expect(vm.hypothesis.expected_funnel_bands).toHaveLength(6);
    expect(vm.testStructure.structure_option).toBe("A_multi_ad_single_adset");
    expect(vm.audienceAdSets).toHaveLength(1);
    expect(vm.branchPoints).toHaveLength(11);
  });

  it("branchPoints carry every branch_id from master Section 10", () => {
    const vm = buildV5ViewModel(makeV5Plan());
    expect(vm.branchPoints.map((b) => b.branch_id).sort()).toEqual([...BRANCH_IDS].sort());
  });

  it("ownership + restraint pass through verbatim", () => {
    const vm = buildV5ViewModel(makeV5Plan());
    expect(vm.ownership.blot_recommends_proactively).toContain("budget_scale_within_20pct");
    expect(vm.ownership.user_initiates_only).toContain("change_offer");
    expect(vm.restraint).toHaveLength(2);
    expect(vm.restraint[0].not_doing).toBe("parallel_ad_set_angle_testing");
  });

  it("playbook_versions + source_inputs_snapshot pass through", () => {
    const vm = buildV5ViewModel(makeV5Plan());
    expect(vm.playbookVersions.funnelTaxonomy).toBe("v1");
    expect(vm.sourceInputsSnapshot.industry).toBe("Beauty & Skincare");
    expect(vm.sourceInputsSnapshot.geo.countries).toEqual(["US"]);
  });

  it("missing nested fields surface as null (not undefined), arrays default to []", () => {
    const vm = buildV5ViewModel({ plan_version: "5.0" });
    expect(vm).not.toBeNull();
    expect(vm.hypothesis).toBeNull();
    expect(vm.testStructure).toBeNull();
    expect(vm.ownership).toBeNull();
    expect(vm.playbookVersions).toBeNull();
    expect(vm.sourceInputsSnapshot).toBeNull();
    expect(vm.audienceAdSets).toEqual([]);
    expect(vm.branchPoints).toEqual([]);
    expect(vm.restraint).toEqual([]);
  });
});
