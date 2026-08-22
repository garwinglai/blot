import { describe, it, expect, vi } from "vitest";
import { fetchAllRows } from "../fetchAllRows";

/**
 * Fake PostgREST builder over a fixed row set, honouring .range() the way the
 * real one does — including the 1000-row cap that started this.
 */
function fakeTable(rows) {
  const order = vi.fn();
  const make = () => ({
    order: (...args) => {
      order(...args);
      return {
        range: async (from, to) => ({
          data: rows.slice(from, Math.min(to + 1, from + 1000)),
          error: null,
        }),
      };
    },
  });
  return { make, order };
}

const rowsOf = (n) => Array.from({ length: n }, (_, i) => ({ id: i, delta: -1 }));

describe("fetchAllRows", () => {
  it("returns everything past the 1000-row cap", async () => {
    // The exact shape of the bug: a ledger of 3813 rows read as 1000.
    const { make } = fakeTable(rowsOf(3813));
    const out = await fetchAllRows(make);
    expect(out).toHaveLength(3813);
    expect(out.reduce((s, r) => s + -r.delta, 0)).toBe(3813);
  });

  it("stops on a short page rather than paging forever", async () => {
    const { make } = fakeTable(rowsOf(1500));
    expect(await fetchAllRows(make)).toHaveLength(1500);
  });

  it("handles an exact multiple of the page size", async () => {
    const { make } = fakeTable(rowsOf(2000));
    expect(await fetchAllRows(make)).toHaveLength(2000);
  });

  it("handles an empty table", async () => {
    const { make } = fakeTable([]);
    expect(await fetchAllRows(make)).toEqual([]);
  });

  it("always sorts, so pages cannot overlap or skip", async () => {
    const { make, order } = fakeTable(rowsOf(10));
    await fetchAllRows(make, { orderBy: "user_id" });
    expect(order).toHaveBeenCalledWith("user_id", { ascending: true });
  });

  it("throws on a query error instead of returning a partial read", async () => {
    const make = () => ({
      order: () => ({ range: async () => ({ data: null, error: { message: "boom" } }) }),
    });
    await expect(fetchAllRows(make, { label: "credit_ledger" })).rejects.toThrow(
      /credit_ledger page 0 failed: boom/
    );
  });
});
