import { describe, it, expect } from "vitest";
import { mergeLedger } from "../editLedger";
import { buildLedgerRevert } from "../ledgerRevert";
import { deepMergePlanData } from "@/lib/ads/plan/planEditTransforms";

// A plan with one ad set carrying geo + a conversion event, so both plan-level
// and per-ad-set reverts have something to restore.
const plan = (over = {}, adSetOver = {}) => ({
  budget_period: "daily",
  daily_budget_cents: 70000,
  schedule: { duration_days: 14 },
  objective: "OUTCOME_SALES",
  campaigns: [
    {
      ad_sets: [
        {
          optimization_event: "PURCHASE",
          budget_cents: 35000,
          targeting: {
            geo_locations: { countries: ["US"], regions: [], custom_locations: [] },
            countries: ["US"],
          },
          ...adSetOver,
        },
      ],
    },
  ],
  ...over,
});

// Apply one row's revert (against the edited plan) and report whether the row
// then drops from the ledger — i.e. the field is back to its baseline.
function revertDropsRow(before, after, field) {
  const led = mergeLedger(null, before, after);
  const entry = led.entries.find((e) => e.field === field);
  expect(entry, `ledger should have a row for ${field}`).toBeTruthy();

  const revert = buildLedgerRevert(entry, led.baseline, after);
  expect(revert, `buildLedgerRevert should resolve ${field}`).toBeTruthy();

  const reverted = deepMergePlanData(after, revert.updates);
  const led2 = mergeLedger(led, after, reverted);
  return !led2.entries.some((e) => e.field === field);
}

describe("buildLedgerRevert — round trip restores baseline", () => {
  it("reverts a plan-level budget edit", () => {
    expect(revertDropsRow(plan(), plan({ daily_budget_cents: 30000 }), "budget")).toBe(true);
  });

  it("reverts a duration edit", () => {
    expect(revertDropsRow(plan(), plan({ schedule: { duration_days: 30 } }), "duration")).toBe(true);
  });

  it("reverts a per-ad-set optimization event edit", () => {
    const after = plan({}, { optimization_event: "ADD_TO_CART" });
    expect(revertDropsRow(plan(), after, "optimization_event#0")).toBe(true);
  });

  it("reverts a per-ad-set budget edit", () => {
    const after = plan({}, { budget_cents: 20000 });
    expect(revertDropsRow(plan(), after, "budget#0")).toBe(true);
  });

  it("reverts a per-ad-set geo edit (fan-out against the current plan)", () => {
    const after = plan(
      {},
      { targeting: { geo_locations: { countries: ["CA"], regions: [], custom_locations: [] }, countries: ["CA"] } },
    );
    expect(revertDropsRow(plan(), after, "geo#0")).toBe(true);
  });

  it("returns null for an unknown field", () => {
    expect(buildLedgerRevert({ field: "mystery" }, plan(), plan())).toBeNull();
  });

  it("returns null without a baseline", () => {
    expect(buildLedgerRevert({ field: "budget" }, null, plan())).toBeNull();
  });
});
