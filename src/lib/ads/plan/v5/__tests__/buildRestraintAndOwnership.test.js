import { describe, it, expect } from "vitest";
import { buildOwnership, buildRestraint } from "../buildRestraintAndOwnership";

describe("buildOwnership", () => {
  it("returns master Section 15 verbatim defaults", () => {
    const o = buildOwnership();
    expect(o.blot_recommends_proactively).toEqual([
      "budget_scale_within_20pct",
      "add_creative_to_existing_adset",
      "pause_underperforming_ad",
      "regenerate_plan_on_input_drift",
    ]);
    expect(o.user_initiates_only).toEqual([
      "change_offer",
      "edit_audience",
      "change_landing_page",
      "raise_price",
      "raise_margin",
      "budget_change_over_20pct",
    ]);
  });

  it("returns fresh arrays each call (callers can mutate safely)", () => {
    const a = buildOwnership();
    const b = buildOwnership();
    expect(a.blot_recommends_proactively).not.toBe(b.blot_recommends_proactively);
  });
});

describe("buildRestraint", () => {
  it("always includes lookalike deferral (master Section 9)", () => {
    const items = buildRestraint({ dailyBudgetCents: 100000, learningFloorCents: 1000 });
    const ids = items.map((i) => i.not_doing);
    expect(ids).toContain("lookalike_audience_experimentation");
  });

  it("surfaces Option B restraint when daily budget < 3× learning floor", () => {
    const items = buildRestraint({ dailyBudgetCents: 5000, learningFloorCents: 2500 });
    const ids = items.map((i) => i.not_doing);
    expect(ids).toContain("option_b_parallel_adset_angle_testing");
  });

  it("omits Option B restraint at exactly 3× learning floor and above", () => {
    const exact = buildRestraint({ dailyBudgetCents: 7500, learningFloorCents: 2500 });
    const above = buildRestraint({ dailyBudgetCents: 10000, learningFloorCents: 2500 });
    expect(exact.map((i) => i.not_doing)).not.toContain("option_b_parallel_adset_angle_testing");
    expect(above.map((i) => i.not_doing)).not.toContain("option_b_parallel_adset_angle_testing");
  });

  it("Option B revisit_at carries the unlock threshold in cents", () => {
    const items = buildRestraint({ dailyBudgetCents: 1000, learningFloorCents: 2500 });
    const optionB = items.find((i) => i.not_doing === "option_b_parallel_adset_angle_testing");
    expect(optionB.revisit_at).toEqual({ daily_budget_cents: 7500 });
  });
});
