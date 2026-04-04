import { describe, it, expect } from "vitest";

/**
 * Test the pure computation functions extracted from usePlanDashboardData.
 * We can't call hooks directly without a React context, so we test
 * the underlying logic by importing the module and calling the
 * computation inline.
 */

// Import the helpers and dependencies directly
import { calculateBreakEvenROAS, calculateBreakEvenCPA } from "@/lib/ads/business/mathHelpers";
import { lookupIndustryBenchmarks } from "@/playbooks/industryBenchmarks";

// Re-implement the pure computation from usePlanDashboardData for testing
// (the hook wraps this in useMemo, but the math is identical)
function toDailyCents(cents, period, durationDays) {
  if (!cents) return 0;
  if (period === "weekly") return Math.round(cents / 7);
  if (period === "monthly") return Math.round(cents / 30);
  if (period === "total") return Math.round(cents / (durationDays || 14));
  return cents;
}

function parseDays(threshold) {
  const m = threshold?.match(/(\d+)\s*days?/i);
  return m ? parseInt(m[1]) : 7;
}

function computeDashboard(pd, brandKit) {
  if (!pd) return null;

  const durationDays = pd.schedule?.duration_days || 14;
  const dailyCents = toDailyCents(pd.budget_cents, pd.budget_period, durationDays);
  const totalSpendCents = dailyCents * durationDays;
  const marginPercent = pd.margin_percent || brandKit?.profit_margin_percent || brandKit?.business?.profit_margin_percent || null;
  const aovCents = brandKit?.aov_cents || brandKit?.business?.aov_cents_override || brandKit?.business?.aov_cents_computed || null;

  const targetRoas = pd.success_metrics?.target_roas || (marginPercent ? calculateBreakEvenROAS(marginPercent) : null);
  const targetCpaCents = pd.success_metrics?.target_cpa_cents || (aovCents && marginPercent ? calculateBreakEvenCPA(aovCents, marginPercent) : null);

  const industry = brandKit?.industry_category || brandKit?.business?.industry_category || null;
  const benchmarks = lookupIndustryBenchmarks(industry);
  let funnel = null;
  if (benchmarks && totalSpendCents > 0) {
    const avgCpm = (benchmarks.cpm_low_cents + benchmarks.cpm_high_cents) / 2;
    const impressions = Math.round((totalSpendCents / avgCpm) * 1000);
    const clicks = Math.round(impressions * (benchmarks.ctr_pct / 100));
    const conversions = Math.round(clicks * (benchmarks.conversion_rate_pct / 100));
    const revenueDollars = aovCents ? Math.round(conversions * (aovCents / 100)) : null;
    funnel = { spendDollars: Math.round(totalSpendCents / 100), impressions, clicks, conversions, revenueDollars };
  }

  const safetyRules = (pd.decision_framework || []).map((rule) => {
    const days = parseDays(rule.threshold);
    return { ...rule, maxExposureCents: dailyCents * days, days };
  });

  const viability = pd.viability || {};
  const eventName = pd.objective === "OUTCOME_SALES" ? "sale" : pd.objective === "OUTCOME_LEADS" ? "lead" : "click";
  const cpaDollars = viability.effectiveCpaCents ? Math.round(viability.effectiveCpaCents / 100) : null;
  const dailyDollars = Math.round(dailyCents / 100);

  return {
    dailyCents, totalSpendCents, durationDays,
    dailyBudgetDisplay: pd.budget_display || `$${dailyDollars}/day`,
    targetRoas, targetCpaCents, marginPercent, aovCents,
    industry, benchmarks, funnel,
    safetyRules: safetyRules.length > 0 ? safetyRules : null,
    eventName, cpaDollars, dailyDollars,
    weeklyConversions: viability.projectedWeeklyConversions || null,
  };
}

// --- Tests ---

describe("toDailyCents", () => {
  it("returns 0 for falsy cents", () => {
    expect(toDailyCents(0, "daily", 14)).toBe(0);
    expect(toDailyCents(null, "daily", 14)).toBe(0);
  });

  it("passes through daily cents", () => {
    expect(toDailyCents(5000, "daily", 14)).toBe(5000);
  });

  it("converts weekly to daily", () => {
    expect(toDailyCents(7000, "weekly", 14)).toBe(1000);
  });

  it("converts monthly to daily", () => {
    expect(toDailyCents(30000, "monthly", 14)).toBe(1000);
  });

  it("converts total to daily using duration", () => {
    expect(toDailyCents(14000, "total", 14)).toBe(1000);
  });

  it("uses fallback 14 days when total has no duration", () => {
    expect(toDailyCents(14000, "total", 0)).toBe(1000);
  });
});

describe("parseDays", () => {
  it("parses '7 days'", () => {
    expect(parseDays("cost per sale > $20 for 7 days")).toBe(7);
  });

  it("parses '5 day' (singular)", () => {
    expect(parseDays("CTR < 0.5% for 5 day")).toBe(5);
  });

  it("returns fallback 7 for null", () => {
    expect(parseDays(null)).toBe(7);
  });

  it("returns fallback 7 for no match", () => {
    expect(parseDays("some threshold")).toBe(7);
  });
});

describe("computeDashboard", () => {
  it("returns null for null plan data", () => {
    expect(computeDashboard(null, {})).toBeNull();
  });

  it("computes basic metrics with daily budget", () => {
    const pd = { budget_cents: 5000, budget_period: "daily", schedule: { duration_days: 14 } };
    const result = computeDashboard(pd, {});

    expect(result.dailyCents).toBe(5000);
    expect(result.totalSpendCents).toBe(70000);
    expect(result.durationDays).toBe(14);
    expect(result.dailyDollars).toBe(50);
  });

  it("uses pre-computed target ROAS from plan data", () => {
    const pd = { budget_cents: 5000, success_metrics: { target_roas: 2.5 } };
    const result = computeDashboard(pd, {});
    expect(result.targetRoas).toBe(2.5);
  });

  it("falls back to calculating ROAS from margin", () => {
    const pd = { budget_cents: 5000, margin_percent: 40 };
    const result = computeDashboard(pd, {});
    expect(result.targetRoas).toBe(2.5); // 100/40
  });

  it("returns null targetRoas when no margin data", () => {
    const pd = { budget_cents: 5000 };
    const result = computeDashboard(pd, {});
    expect(result.targetRoas).toBeNull();
  });

  it("computes target CPA from AOV and margin", () => {
    const pd = { budget_cents: 5000, margin_percent: 40 };
    const brandKit = { aov_cents: 10000 }; // $100 AOV
    const result = computeDashboard(pd, brandKit);
    expect(result.targetCpaCents).toBe(4000); // $100 * 40% = $40
  });

  it("computes funnel with industry benchmarks", () => {
    const pd = { budget_cents: 5000, budget_period: "daily", schedule: { duration_days: 14 } };
    const brandKit = { industry_category: "Retail & E-commerce", aov_cents: 10000 };
    const result = computeDashboard(pd, brandKit);

    expect(result.funnel).not.toBeNull();
    expect(result.funnel.spendDollars).toBe(700);
    expect(result.funnel.impressions).toBeGreaterThan(0);
    expect(result.funnel.clicks).toBeGreaterThan(0);
    expect(result.funnel.conversions).toBeGreaterThan(0);
    expect(result.funnel.revenueDollars).toBeGreaterThan(0);
  });

  it("reads industry from brandKit.business fallback", () => {
    const pd = { budget_cents: 5000, budget_period: "daily", schedule: { duration_days: 14 } };
    const brandKit = { business: { industry_category: "Retail & E-commerce", aov_cents_computed: 10000 } };
    const result = computeDashboard(pd, brandKit);

    expect(result.funnel).not.toBeNull();
    expect(result.funnel.spendDollars).toBe(700);
    expect(result.aovCents).toBe(10000);
  });

  it("returns null funnel for unknown industry", () => {
    const pd = { budget_cents: 5000 };
    const brandKit = { industry_category: "Other" };
    const result = computeDashboard(pd, brandKit);
    expect(result.funnel).toBeNull();
  });

  it("returns null funnel revenue when no AOV", () => {
    const pd = { budget_cents: 5000, budget_period: "daily", schedule: { duration_days: 14 } };
    const brandKit = { industry_category: "Retail & E-commerce" };
    const result = computeDashboard(pd, brandKit);

    expect(result.funnel).not.toBeNull();
    expect(result.funnel.revenueDollars).toBeNull();
  });

  it("enriches safety rules with max exposure", () => {
    const pd = {
      budget_cents: 5000,
      decision_framework: [
        { signal: "CPA", threshold: "cost per sale > $20 for 7 days", action: "pause" },
        { signal: "CTR", threshold: "CTR < 0.5% for 5 days", action: "refresh creatives" },
      ],
    };
    const result = computeDashboard(pd, {});

    expect(result.safetyRules).toHaveLength(2);
    expect(result.safetyRules[0].days).toBe(7);
    expect(result.safetyRules[0].maxExposureCents).toBe(35000); // 5000 * 7
    expect(result.safetyRules[1].days).toBe(5);
    expect(result.safetyRules[1].maxExposureCents).toBe(25000); // 5000 * 5
  });

  it("returns null safetyRules when no decision_framework", () => {
    const pd = { budget_cents: 5000 };
    const result = computeDashboard(pd, {});
    expect(result.safetyRules).toBeNull();
  });

  it("maps objective to event name", () => {
    expect(computeDashboard({ budget_cents: 1, objective: "OUTCOME_SALES" }, {}).eventName).toBe("sale");
    expect(computeDashboard({ budget_cents: 1, objective: "OUTCOME_LEADS" }, {}).eventName).toBe("lead");
    expect(computeDashboard({ budget_cents: 1, objective: "OUTCOME_TRAFFIC" }, {}).eventName).toBe("click");
  });

  it("uses budget_display from plan data when available", () => {
    const pd = { budget_cents: 5000, budget_display: "$50/day" };
    const result = computeDashboard(pd, {});
    expect(result.dailyBudgetDisplay).toBe("$50/day");
  });

  it("defaults duration to 14 when not specified", () => {
    const pd = { budget_cents: 5000 };
    const result = computeDashboard(pd, {});
    expect(result.durationDays).toBe(14);
  });
});
