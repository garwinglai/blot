import { describe, it, expect } from "vitest";
import { mergeLedger, clearLedger } from "../editLedger";

const plan = (over = {}) => ({
  budget_period: "daily",
  daily_budget_cents: 70000,
  schedule: { duration_days: 14 },
  objective: "OUTCOME_SALES",
  ...over,
});

describe("mergeLedger", () => {
  it("adds an entry for a changed field with the before value as baseline", () => {
    const before = plan();
    const after = plan({ daily_budget_cents: 30000 });
    const led = mergeLedger(null, before, after);
    expect(led.status).toBe("collecting");
    expect(led.entries).toEqual([{ field: "budget", label: "Budget", from: "$700/day", to: "$300/day" }]);
  });

  it("keeps the ORIGINAL baseline across repeated edits to the same field", () => {
    const led1 = mergeLedger(null, plan(), plan({ daily_budget_cents: 30000 }));
    const led2 = mergeLedger(led1, plan({ daily_budget_cents: 30000 }), plan({ daily_budget_cents: 10000 }));
    expect(led2.entries).toEqual([{ field: "budget", label: "Budget", from: "$700/day", to: "$100/day" }]);
  });

  it("drops a field that returns to its baseline (net-zero)", () => {
    const led1 = mergeLedger(null, plan(), plan({ daily_budget_cents: 30000 }));
    const led2 = mergeLedger(led1, plan({ daily_budget_cents: 30000 }), plan()); // back to $700
    expect(led2.entries).toEqual([]);
  });

  it("accumulates multiple distinct fields", () => {
    const led1 = mergeLedger(null, plan(), plan({ daily_budget_cents: 30000 }));
    const led2 = mergeLedger(led1, plan({ daily_budget_cents: 30000 }), plan({ daily_budget_cents: 30000, objective: "OUTCOME_LEADS" }));
    expect(led2.entries.map((e) => e.field).sort()).toEqual(["budget", "objective"]);
    expect(led2.entries.find((e) => e.field === "objective")).toEqual({
      field: "objective", label: "Objective", from: "SALES", to: "LEADS",
    });
  });

  it("tracks CBO to ABO via budget_control", () => {
    const led = mergeLedger(null, { budget_level: "campaign" }, { budget_level: "adset" });
    expect(led.entries).toEqual([{ field: "budget_control", label: "Budget control", from: "CBO", to: "ABO" }]);
  });

  // Adding an ad on the Ads page bumps test_structure.ad_count, which is what
  // puts the change in front of Blot for a budget re-check.
  it("records an ad-count change", () => {
    const before = plan({ test_structure: { ad_count: 3, angles_planned: 2, ads_per_angle: 2 } });
    const after = plan({ test_structure: { ad_count: 4, angles_planned: 2, ads_per_angle: 2 } });
    const led = mergeLedger(null, before, after);
    expect(led.entries).toEqual([{ field: "ad_count", label: "Ads", from: "3", to: "4" }]);
  });

  it("drops the ad-count entry once the added ad is removed again", () => {
    const at = (n) => plan({ test_structure: { ad_count: n, angles_planned: 2, ads_per_angle: 2 } });
    const led1 = mergeLedger(null, at(3), at(4));
    const led2 = mergeLedger(led1, at(4), at(3));
    expect(led2.entries).toEqual([]);
  });

  it("resets to a fresh ledger after a terminal status", () => {
    const terminal = { status: "reanalyzed", entries: [{ field: "budget", label: "Budget", from: "$700/day", to: "$300/day" }] };
    const led = mergeLedger(terminal, plan({ daily_budget_cents: 30000 }), plan({ daily_budget_cents: 30000, objective: "OUTCOME_LEADS" }));
    // Only the new edit is present — the reanalyzed budget entry does not carry over.
    expect(led.entries.map((e) => e.field)).toEqual(["objective"]);
  });
});

describe("mergeLedger — per-ad-set", () => {
  const withSets = (sets) => ({ ...plan(), campaigns: [{ ad_sets: sets }] });

  it("records a per-ad-set field change keyed by index", () => {
    const before = withSets([{ optimization_event: "PURCHASE", targeting: {} }]);
    const after = withSets([{ optimization_event: "ADD_TO_CART", targeting: {} }]);
    const led = mergeLedger(null, before, after);
    expect(led.entries).toContainEqual({
      field: "optimization_event#0",
      label: "Ad set 1 · optimization event",
      from: "PURCHASE",
      to: "ADD_TO_CART",
    });
  });

  it("keeps per-ad-set entries distinct across indexes", () => {
    const before = withSets([{ budget_cents: 10000, targeting: {} }, { budget_cents: 10000, targeting: {} }]);
    const after = withSets([{ budget_cents: 20000, targeting: {} }, { budget_cents: 10000, targeting: {} }]);
    const led = mergeLedger(null, before, after);
    expect(led.entries.map((e) => e.field)).toEqual(["budget#0"]);
    expect(led.entries[0].label).toBe("Ad set 1 · budget");
    expect(led.entries[0]).toMatchObject({ from: "$100/day", to: "$200/day" });
  });

  it("drops a per-ad-set entry that reverts to baseline", () => {
    const led1 = mergeLedger(null, withSets([{ optimization_event: "PURCHASE", targeting: {} }]), withSets([{ optimization_event: "ADD_TO_CART", targeting: {} }]));
    const led2 = mergeLedger(led1, withSets([{ optimization_event: "ADD_TO_CART", targeting: {} }]), withSets([{ optimization_event: "PURCHASE", targeting: {} }]));
    expect(led2.entries).toEqual([]);
  });
});

describe("clearLedger", () => {
  it("marks terminal and preserves entries for the confirmation display", () => {
    const led = { status: "collecting", entries: [{ field: "budget" }] };
    expect(clearLedger(led, "denied")).toEqual({ status: "denied", entries: [{ field: "budget" }] });
  });
});
