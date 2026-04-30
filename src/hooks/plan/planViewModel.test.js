import { describe, it, expect } from "vitest";
import {
  buildV4ViewModel,
  isV4Plan,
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
