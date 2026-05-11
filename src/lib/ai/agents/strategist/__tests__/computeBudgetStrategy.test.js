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
const baseCtx = { meta: { calibrated_metrics: null } };

describe("computeBudgetStrategy", () => {
  it("returns null when there's no budget recommendation", () => {
    expect(computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: null, archetype: "BROAD_ACQUISITION",
    })).toBeNull();
  });

  it("default case — no signals, single recommendation + steady option", () => {
    const s = computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: baseRec, archetype: "BROAD_ACQUISITION", extracted: null,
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
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: { ...baseRec, stated_daily_cents: 5000 }, archetype: "BROAD_ACQUISITION", extracted,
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
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: baseRec, archetype: "BROAD_ACQUISITION", extracted,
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
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: baseRec, archetype: "BROAD_ACQUISITION", extracted,
    });
    expect(s.case).toBe("deadline_locked");
    expect(s.honored_user_inputs).toContain("stated_deadline");
  });

  it("volume_target — case fires regardless of other signals", () => {
    const extracted = { stated_volume_target: 50 };
    const s = computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: baseRec, archetype: "BROAD_ACQUISITION", extracted,
    });
    expect(s.case).toBe("volume_target");
    expect(s.honored_user_inputs).toContain("stated_volume_target");
  });

  it("roas_target — fires on stated ROAS", () => {
    const extracted = { stated_roas_target: 3 };
    const s = computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: baseRec, archetype: "BROAD_ACQUISITION", extracted,
    });
    expect(s.case).toBe("roas_target");
    expect(s.honored_user_inputs).toContain("stated_roas_target");
  });

  it("cpa_cap — fires + warns when cap below projected", () => {
    const extracted = { stated_cpa_cap_cents: 2000 }; // under 4000 projected
    const s = computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: baseRec, archetype: "BROAD_ACQUISITION", extracted,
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
      workingDraft: baseDraft,
      contextSnapshot: calibratedCtx,
      budgetRecommendation: { ...baseRec, stated_daily_cents: 60000 },
      archetype: "BROAD_ACQUISITION",
      extracted,
    });
    // Deadline takes priority over frontload — frontload is offered as
    // alternative, but stated_deadline locks the case.
    expect(s.case).toBe("deadline_locked");
    expect(s.frontload_option.eligible).toBe(true);
  });

  it("frontload NOT eligible when archetype is multi-ad-set", () => {
    const calibratedCtx = { meta: { calibrated_metrics: { confidence: "high" } } };
    const inThreeDays = new Date(Date.now() + 3 * 86400 * 1000).toISOString();
    const extracted = { stated_daily_cents: 80000, stated_deadline: inThreeDays };
    const s = computeBudgetStrategy({
      workingDraft: baseDraft,
      contextSnapshot: calibratedCtx,
      budgetRecommendation: { ...baseRec, stated_daily_cents: 80000 },
      archetype: "BROAD_PLUS_RETENTION",
      extracted,
    });
    expect(s.frontload_option.eligible).toBe(false);
    expect(s.frontload_option.reason).toContain("multi_ad_set_archetype");
  });

  it("kill rule defaults to min(projected×1.5, break_even)", () => {
    // projected 4000 × 1.5 = 6000; break_even 5000 → kill = 5000.
    const s = computeBudgetStrategy({
      workingDraft: baseDraft, contextSnapshot: baseCtx, budgetRecommendation: baseRec, archetype: "BROAD_ACQUISITION", extracted: null,
    });
    expect(s.kill_cpa_cents).toBe(5000);
    expect(s.kill_at_day).toBe(3);
  });
});
