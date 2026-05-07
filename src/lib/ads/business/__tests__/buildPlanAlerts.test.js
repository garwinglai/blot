import { describe, it, expect } from "vitest";
import { buildPlanAlertsText } from "../buildPlanAlerts";

const baseViabilityHigh = {
  learningPhaseRisk: "high",
  projectedWeeklyConversions: 18,
  recommendedBudgetCents: 36000,
};

const basePlanWithRetention = {
  objective: "OUTCOME_SALES",
  daily_budget_cents: 18000,
  viability: baseViabilityHigh,
  ad_sets: [
    { role: "prospecting" },
    { role: "retention" },
  ],
};

describe("buildPlanAlertsText — retention budget mismatch", () => {
  it("fires the retention-specific alert when budget can't fund both ad sets", () => {
    const text = buildPlanAlertsText(basePlanWithRetention);
    expect(text).toContain("Your budget covers one ad set, not both");
    expect(text).toContain("$360"); // bump target named
    expect(text).toContain("Drop retargeting");
    expect(text).toContain("$180"); // current daily echoed
    // Action phrasings the LLM intent layer recognizes via propose_plan_edit:
    expect(text).toContain('"bump my budget to $360"');
    expect(text).toContain('"switch to cold audience only"');
    // Section header for the action bullets:
    expect(text).toContain("*Recommended actions:*");
    // Closing offer that invites changes:
    expect(text).toContain("Tell me which changes you want");
  });

  it("suppresses the generic learning alert when the retention alert fires", () => {
    const text = buildPlanAlertsText(basePlanWithRetention);
    // Generic learning alert headlines that should NOT appear
    expect(text).not.toContain("Budget is too low to learn");
    expect(text).not.toContain("Budget is tight for the first week");
  });

  it("falls back to the generic learning alert when there's no retention ad set", () => {
    const planNoRetention = {
      ...basePlanWithRetention,
      ad_sets: [{ role: "prospecting" }],
    };
    const text = buildPlanAlertsText(planNoRetention);
    expect(text).not.toContain("Your budget covers one ad set, not both");
    expect(text).toMatch(/Budget is (too low to learn|tight for the first week)/);
  });

  it("falls back to the generic alert when there are no ad sets at all", () => {
    const planNoAdSets = { ...basePlanWithRetention, ad_sets: [] };
    const text = buildPlanAlertsText(planNoAdSets);
    expect(text).not.toContain("Your budget covers one ad set, not both");
  });

  it("does not fire when viability is healthy", () => {
    const planHealthy = {
      ...basePlanWithRetention,
      viability: { learningPhaseRisk: "healthy", projectedWeeklyConversions: 80 },
    };
    const text = buildPlanAlertsText(planHealthy);
    expect(text).not.toContain("Your budget covers one ad set, not both");
    expect(text).toContain("Looks healthy");
  });

  it("includes both the bump-budget and drop-retargeting actions as bullets", () => {
    const text = buildPlanAlertsText(basePlanWithRetention);
    expect(text).toMatch(/- \*\*Raise daily to \$360\*\*/);
    expect(text).toMatch(/- \*\*Drop retargeting\*\*/);
  });

  it("names the retention concept by role, not jargon", () => {
    const text = buildPlanAlertsText(basePlanWithRetention);
    expect(text.toLowerCase()).toContain("retargeting");
  });
});

describe("buildPlanAlertsText — past-vs-industry sanity anomaly", () => {
  const healthyPlan = {
    objective: "OUTCOME_SALES",
    daily_budget_cents: 28000,
    ad_sets: [{ role: "prospecting" }],
    viability: { learningPhaseRisk: "healthy", projectedWeeklyConversions: 60 },
  };

  it("fires when user past CTR is >2× industry", () => {
    const text = buildPlanAlertsText({
      ...healthyPlan,
      metric_anomaly: {
        // Only CTR diverges. CPM, CVR, CPA all match industry so CTR is the
        // sole anomaly surfaced. (In production cpa_cents is derived from the
        // funnel; tests pass it explicitly to control which metric wins.)
        user: { cpm_cents: 1200, ctr_pct: 5.4, cvr_pct: 1.8, cpa_cents: 4166 },
        industry: { cpm_cents: 1200, ctr_pct: 1.6, cvr_pct: 1.8, cpa_cents: 4166 },
        industry_recommended_daily_cents: 30000,
        user_blended_recommended_daily_cents: 9000,
        past_weight: 0.85,
      },
    });
    expect(text).toContain("Your past CTR is unusually high");
    expect(text).toContain("3.4×");
    expect(text).toContain("$300"); // industry-only daily
    expect(text).toContain("$90");  // blended daily
    expect(text).toContain("won't repeat");
  });

  it("fires when user past CPM is <0.5× industry", () => {
    const text = buildPlanAlertsText({
      ...healthyPlan,
      metric_anomaly: {
        // Only CPM diverges. Other metrics match industry.
        user: { cpm_cents: 400, ctr_pct: 1.6, cvr_pct: 1.8, cpa_cents: 4166 },
        industry: { cpm_cents: 1200, ctr_pct: 1.6, cvr_pct: 1.8, cpa_cents: 4166 },
        industry_recommended_daily_cents: 30000,
        user_blended_recommended_daily_cents: 12000,
        past_weight: 0.7,
      },
    });
    expect(text).toContain("Your past CPM is unusually low");
    expect(text).toContain("3.0× lower"); // CPM low direction
  });

  it("does not fire when divergence stays within ±2×", () => {
    const text = buildPlanAlertsText({
      ...healthyPlan,
      metric_anomaly: {
        user: { cpm_cents: 1500, ctr_pct: 1.9, cvr_pct: 2.0, cpa_cents: 3947 },
        industry: { cpm_cents: 1200, ctr_pct: 1.6, cvr_pct: 1.8, cpa_cents: 4166 },
        industry_recommended_daily_cents: 30000,
        user_blended_recommended_daily_cents: 28000,
        past_weight: 0.5,
      },
    });
    expect(text).not.toContain("unusually");
  });

  it("does not fire when metric_anomaly is null (no past calibration was used)", () => {
    const text = buildPlanAlertsText({ ...healthyPlan, metric_anomaly: null });
    expect(text).not.toContain("unusually");
  });

  it("surfaces the most divergent metric when multiple flag", () => {
    const text = buildPlanAlertsText({
      ...healthyPlan,
      metric_anomaly: {
        // CTR ratio = 5.0× (way past 2× threshold), CPM ratio = 2.5×.
        // CPA pinned to industry so it doesn't compound CTR. CTR wins.
        user: { cpm_cents: 3000, ctr_pct: 8.0, cvr_pct: 1.8, cpa_cents: 4166 },
        industry: { cpm_cents: 1200, ctr_pct: 1.6, cvr_pct: 1.8, cpa_cents: 4166 },
        industry_recommended_daily_cents: 30000,
        user_blended_recommended_daily_cents: 15000,
        past_weight: 0.85,
      },
    });
    expect(text).toContain("Your past CTR is unusually high");
    expect(text).not.toContain("Your past CPM is unusually");
  });

  it("co-exists with the retention budget mismatch alert", () => {
    const text = buildPlanAlertsText({
      ...basePlanWithRetention,
      metric_anomaly: {
        user: { cpm_cents: 1200, ctr_pct: 5.4, cvr_pct: 1.8, cpa_cents: 4166 },
        industry: { cpm_cents: 1200, ctr_pct: 1.6, cvr_pct: 1.8, cpa_cents: 4166 },
        industry_recommended_daily_cents: 30000,
        user_blended_recommended_daily_cents: 9000,
        past_weight: 0.85,
      },
    });
    expect(text).toContain("Your budget covers one ad set, not both");
    expect(text).toContain("Your past CTR is unusually high");
  });
});
