/**
 * Selector smoke tests — three representative input shapes confirm the
 * decision tree picks the right archetype. Phase 10 fixtures will expand
 * this with full conversation traces; for now this catches regressions
 * in the per-archetype applicability rules.
 */

import { describe, it, expect } from "vitest";
import { selectArchetype } from "../selector";

describe("selectArchetype", () => {
  it("picks COLD_LAUNCH when cohort empty and pixel virgin", () => {
    const out = selectArchetype({
      cohort_size: 0,
      cohort_repeat_rate: 0,
      cohort_match_count: null,
      daily_budget_cents: 5000,
      target_cpa_cents: 3000,
      duration_days: 14,
      launch_date: null,
      has_meta_pixel: false,
      pixel_purchase_events_28d: null,
    });
    expect(out.archetype_name).toBe("COLD_LAUNCH");
  });

  it("picks BROAD_PLUS_RETENTION when cohort gates pass + budget supports learning on both ad sets", () => {
    const out = selectArchetype({
      cohort_size: 1500,
      cohort_repeat_rate: 0.35,
      cohort_match_count: 800,
      daily_budget_cents: 60000,
      target_cpa_cents: 1500,
      duration_days: 14,
      launch_date: null,
      has_meta_pixel: true,
      pixel_purchase_events_28d: 200,
    });
    expect(out.archetype_name).toBe("BROAD_PLUS_RETENTION");
    expect(out.reason_code).toBe("retention_justified");
  });

  it("falls back to BROAD_ACQUISITION when cohort exists but retention gates fail", () => {
    const out = selectArchetype({
      cohort_size: 300,
      cohort_repeat_rate: 0.15,
      cohort_match_count: 150,
      daily_budget_cents: 10000,
      target_cpa_cents: 2500,
      duration_days: 14,
      launch_date: null,
      has_meta_pixel: true,
      pixel_purchase_events_28d: 80,
    });
    expect(out.archetype_name).toBe("BROAD_ACQUISITION");
  });

  it("returns considered list with all 3 archetypes evaluated", () => {
    const out = selectArchetype({
      cohort_size: 1500,
      cohort_repeat_rate: 0.35,
      cohort_match_count: 800,
      daily_budget_cents: 60000,
      target_cpa_cents: 1500,
      duration_days: 14,
      launch_date: null,
      has_meta_pixel: true,
      pixel_purchase_events_28d: 200,
    });
    const names = out.considered.map((c) => c.name).sort();
    expect(names).toEqual(["BROAD_ACQUISITION", "BROAD_PLUS_RETENTION", "COLD_LAUNCH"]);
  });
});
