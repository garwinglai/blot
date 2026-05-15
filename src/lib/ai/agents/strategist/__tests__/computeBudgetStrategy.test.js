/**
 * computeBudgetStrategy — deterministic case classifier tests.
 *
 * Each case fires a different per-card layout + chat template, so the
 * classifier needs to land in the right bucket for every reasonable user
 * statement. Tests exercise: no-input default, daily-below-floor,
 * total-only, deadline-locked, volume-target, ROAS-target, CPA-cap,
 * frontload-eligible.
 */

import { describe, it, expect } from "vitest";
import { computeBudgetStrategy } from "../computeBudgetStrategy";

const baseRec = {
  break_even_cpa_cents: 5000,
  target_cpa_cents: 3500,
  projected_cpa_cents: 4000,
  projected_source: "industry_benchmarks",
  projected_confidence: "moderate",
  projected_layer: 5,
  recommended_daily_cents: 28572, // 4000 × 50 / 7
  stated_daily_cents: null,
  variance_ratio: null,
  verdict: "missing",
  profitable: true,
  aov_cents: 10000,
  margin_pct: 50,
};

const baseDraft = {
  user_inputs: { budget_intent: null },
  blot_decisions: {},
};

function draftWithAdSetCount(count) {
  const adSets = Array.from({ length: count }, (_, i) => ({ name: `as_${i}` }));
  return {
    user_inputs: { budget_intent: null },
    blot_decisions: {
      proposed_plan: { campaigns: [{ ad_sets: adSets }] },
    },
  };
}
const baseCtx = { meta: { calibrated_metrics: null } };

describe("computeBudgetStrategy", () => {
  it("returns null when there's no budget recommendation", () => {
    expect(computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: null,
    })).toBeNull();
  });

  it("default case — no signals, single recommendation + steady option", () => {
    const s = computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: baseRec, extracted: null,
    });
    expect(s.case).toBe("default");
    expect(s.recommended_daily_cents).toBe(baseRec.recommended_daily_cents);
    expect(s.recommended_duration_days).toBe(7);
    expect(s.options.some((o) => /steady/i.test(o.label))).toBe(true);
    expect(s.frontload_option.eligible).toBe(false);
    expect(s.honored_user_inputs).toEqual([]);
  });

  it("daily_below_floor — stated daily under 70% of floor surfaces both paths", () => {
    const extracted = { stated_daily_cents: 5000 }; // way under 28k floor
    const s = computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: { ...baseRec, stated_daily_cents: 5000 }, extracted,
    });
    expect(s.case).toBe("daily_below_floor");
    expect(s.options.length).toBeGreaterThanOrEqual(2);
    expect(s.options[0].duration_days).toBeGreaterThan(7); // longer runway
    expect(s.options[1].daily_cents).toBe(baseRec.recommended_daily_cents);
    expect(s.honored_user_inputs).toContain("stated_daily");
  });

  it("total_only — splits a stated total into aggressive/conservative", () => {
    const extracted = { stated_total_cents: 200000, stated_period: "total" };
    const s = computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: baseRec, extracted,
    });
    expect(s.case).toBe("total_only");
    expect(s.options.length).toBe(2);
    expect(s.options[0].duration_days).toBe(4);
    expect(s.options[1].duration_days).toBe(7);
    expect(s.honored_user_inputs).toContain("stated_total");
  });

  it("deadline_locked — duration honored from deadline", () => {
    const inFiveDays = new Date(Date.now() + 5 * 86400 * 1000).toISOString();
    const extracted = { stated_deadline: inFiveDays };
    const s = computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: baseRec, extracted,
    });
    expect(s.case).toBe("deadline_locked");
    expect(s.honored_user_inputs).toContain("stated_deadline");
  });

  it("volume_target — case fires regardless of other signals", () => {
    const extracted = { stated_volume_target: 50 };
    const s = computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: baseRec, extracted,
    });
    expect(s.case).toBe("volume_target");
    expect(s.honored_user_inputs).toContain("stated_volume_target");
  });

  it("roas_target — fires on stated ROAS", () => {
    const extracted = { stated_roas_target: 3 };
    const s = computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: baseRec, extracted,
    });
    expect(s.case).toBe("roas_target");
    expect(s.honored_user_inputs).toContain("stated_roas_target");
  });

  it("cpa_cap — fires + warns when cap below projected", () => {
    const extracted = { stated_cpa_cap_cents: 2000 }; // under 4000 projected
    const s = computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: baseRec, extracted,
    });
    expect(s.case).toBe("cpa_cap");
    expect(s.warnings.length).toBeGreaterThan(0);
    expect(s.honored_user_inputs).toContain("stated_cpa_cap");
  });

  it("frontload_eligible — promotes when calibrated≥med + decision velocity + 2× floor + single ad set", () => {
    const calibratedCtx = { meta: { calibrated_metrics: { confidence: "med" } } };
    const inThreeDays = new Date(Date.now() + 3 * 86400 * 1000).toISOString();
    // stated daily 60k > 2× floor 28572 ✓
    const extracted = { stated_daily_cents: 60000, stated_deadline: inThreeDays };
    const s = computeBudgetStrategy({
      workingDraft: draftWithAdSetCount(1),
      contextSnapshot: calibratedCtx,
      budgetRecommendation: { ...baseRec, stated_daily_cents: 60000 },
      extracted,
    });
    // Deadline takes priority over frontload — frontload is offered as
    // alternative, but stated_deadline locks the case.
    expect(s.case).toBe("deadline_locked");
    expect(s.frontload_option.eligible).toBe(true);
  });

  it("frontload NOT eligible when plan has multiple ad sets", () => {
    const calibratedCtx = { meta: { calibrated_metrics: { confidence: "high" } } };
    const inThreeDays = new Date(Date.now() + 3 * 86400 * 1000).toISOString();
    const extracted = { stated_daily_cents: 80000, stated_deadline: inThreeDays };
    const s = computeBudgetStrategy({
      workingDraft: draftWithAdSetCount(2),
      contextSnapshot: calibratedCtx,
      budgetRecommendation: { ...baseRec, stated_daily_cents: 80000 },
      extracted,
    });
    expect(s.frontload_option.eligible).toBe(false);
    expect(s.frontload_option.reason).toContain("multi_ad_set_plan");
  });

  it("kill rule defaults to min(projected×1.5, break_even)", () => {
    // projected 4000 × 1.5 = 6000; break_even 5000 → kill = 5000.
    const s = computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: baseRec, extracted: null,
    });
    expect(s.kill_cpa_cents).toBe(5000);
    expect(s.kill_at_day).toBe(3);
  });

  it("monthly_period — below floor surfaces stay-vs-raise paths", () => {
    // $500/month → ~$17/day, well below the $285.72 floor.
    const extracted = { stated_total_cents: 50000, stated_period: "monthly" };
    const s = computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: baseRec, extracted,
    });
    expect(s.case).toBe("monthly_period");
    expect(s.stated_shape).toBe("monthly");
    expect(s.options.length).toBe(2);
    // First option = user's pace, stretched runway. Second = floor + 7d.
    expect(s.options[0].daily_cents).toBe(Math.round(50000 / 30));
    expect(s.options[0].duration_days).toBeGreaterThan(7);
    expect(s.options[1].daily_cents).toBe(baseRec.recommended_daily_cents);
    expect(s.options[1].duration_days).toBe(7);
    // Blot recommends the floor when user's stated pace is below it.
    expect(s.recommended_daily_cents).toBe(baseRec.recommended_daily_cents);
    expect(s.honored_user_inputs).toContain("stated_total");
  });

  it("weekly_period — daily-equiv above floor confirms the translation", () => {
    // $3500/week → $500/day, comfortably above the $285.72 floor.
    const extracted = { stated_total_cents: 350000, stated_period: "weekly" };
    const s = computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: baseRec, extracted,
    });
    expect(s.case).toBe("weekly_period");
    expect(s.stated_shape).toBe("weekly");
    expect(s.options.length).toBe(1);
    expect(s.options[0].daily_cents).toBe(Math.round(350000 / 7));
    expect(s.options[0].duration_days).toBe(7);
    // Blot honors the user's pace when it clears the floor.
    expect(s.recommended_daily_cents).toBe(Math.round(350000 / 7));
  });
});
