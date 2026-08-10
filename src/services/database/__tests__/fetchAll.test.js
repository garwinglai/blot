import { describe, it, expect } from "vitest";
import { fetchAll } from "../fetchAll";

/**
 * The bug this guards: PostgREST silently caps a response at the project's max
 * rows (1000 by default). A plain .select() on a table that is being SUMMED
 * therefore returns a short answer with no error, which is how /admin/revenue
 * understated AI cost. A bigger .limit() does not help — the server cap wins.
 */

// Minimal PostgREST stand-in: never returns more than `cap` rows per request,
// exactly like the real server.
function fakeClient({ total, cap = 1000, error = null }) {
  const calls = [];
  return {
    calls,
    from() {
      const q = {
        select: () => q,
        eq: () => q,
        order: () => q,
        range: (from, to) => {
          calls.push([from, to]);
          if (error) return Promise.resolve({ data: null, error: { message: error } });
          const size = Math.min(to - from + 1, cap);
          const rows = [];
          for (let i = from; i < Math.min(from + size, total); i++) rows.push({ i });
          return Promise.resolve({ data: rows, error: null });
        },
      };
      return q;
    },
  };
}

describe("fetchAll", () => {
  it("returns every row when the total exceeds the server cap", async () => {
    const client = fakeClient({ total: 2888 });
    const rows = await fetchAll(client, "credit_ledger", "est_cost_usd");
    expect(rows).toHaveLength(2888);
    // Three full pages then a short one, which is what ends the loop.
    expect(client.calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });

  it("stops after one request when the table is smaller than a page", async () => {
    const client = fakeClient({ total: 17 });
    const rows = await fetchAll(client, "payments", "amount_usd");
    expect(rows).toHaveLength(17);
    expect(client.calls).toHaveLength(1);
  });

  it("keeps paging when the last page lands exactly on the boundary", async () => {
    const client = fakeClient({ total: 2000 });
    const rows = await fetchAll(client, "credit_ledger", "est_cost_usd");
    expect(rows).toHaveLength(2000);
    // A full page is ambiguous, so it must ask again and get an empty page back.
    expect(client.calls).toHaveLength(3);
  });

  it("returns an empty array for an empty table", async () => {
    const rows = await fetchAll(fakeClient({ total: 0 }), "payments", "amount_usd");
    expect(rows).toEqual([]);
  });

  it("throws with the table name rather than silently returning a partial sum", async () => {
    const client = fakeClient({ total: 10, error: "boom" });
    await expect(fetchAll(client, "payments", "amount_usd")).rejects.toThrow(
      "fetchAll(payments): boom",
    );
  });

  it("passes the caller's filters through on every page", async () => {
    const seen = [];
    const client = fakeClient({ total: 1500 });
    await fetchAll(client, "credit_ledger", "est_cost_usd", (q) => {
      seen.push("applied");
      return q.eq("reason", "debit");
    });
    expect(seen).toHaveLength(2); // once per page, so page 2 stays filtered
  });
});
