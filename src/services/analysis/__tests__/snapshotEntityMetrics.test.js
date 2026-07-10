import { describe, it, expect } from "vitest";
import { snapshotEntityMetrics } from "../snapshotEntityMetrics";

// Chainable fake that records the .eq() filters so we can assert the query is
// scoped to the entity's own grain, and returns a preset row from maybeSingle().
function mockSupabase(row) {
  const filters = {};
  const chain = {
    select: () => chain,
    eq: (col, val) => { filters[col] = val; return chain; },
    order: () => chain,
    limit: () => chain,
    maybeSingle: () => ({ data: row, error: null }),
  };
  return { from: () => chain, _filters: filters };
}

describe("snapshotEntityMetrics", () => {
  it("returns {} when required args are missing", async () => {
    expect(await snapshotEntityMetrics(null, "u1", "adset", "a1")).toEqual({});
    expect(await snapshotEntityMetrics(mockSupabase(null), "u1", "adset", null)).toEqual({});
  });

  it("scopes the query to the entity's own grain", async () => {
    const db = mockSupabase({ spend_cents: 500, conversions: 2 });
    await snapshotEntityMetrics(db, "u1", "adset", "adset123");
    expect(db._filters).toEqual({ user_id: "u1", entity_type: "adset", entity_id: "adset123" });
  });

  it("returns the row when found", async () => {
    const row = { date: "2026-07-08", spend_cents: 500, conversions: 2 };
    const result = await snapshotEntityMetrics(mockSupabase(row), "u1", "ad", "ad9");
    expect(result).toEqual(row);
  });

  it("returns {} when the entity has no synced row yet", async () => {
    const result = await snapshotEntityMetrics(mockSupabase(null), "u1", "adset", "fresh");
    expect(result).toEqual({});
  });
});
