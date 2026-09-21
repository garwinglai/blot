/**
 * The claim is what stops an owner paying twice for one report, so it gets tested
 * against the two things that actually happen in production: two sweeps overlapping,
 * and a function killed mid-run leaving its claim behind.
 */
import { describe, it, expect, vi } from "vitest";
import { claimDueSchedules, LEASE_MINUTES } from "../claimDueSchedules";

const NOW = new Date("2026-09-21T14:00:00Z");

/**
 * A client that records the claim attempts and lets the test decide which ones win,
 * standing in for Postgres settling the race.
 */
function mockClient(rows, { winners = null } = {}) {
  const attempts = [];
  const select = {
    select: () => select,
    eq: () => select,
    not: () => select,
    lte: () => select,
    or: () => select,
    order: () => select,
    limit: () => Promise.resolve({ data: rows, error: null }),
  };

  return {
    attempts,
    client: {
      from: () => ({
        ...select,
        update: (patch) => {
          const chain = { id: null };
          const api = {
            eq: (col, val) => {
              if (col === "id") chain.id = val;
              return api;
            },
            is: () => api,
            select: () => ({
              maybeSingle: () => {
                attempts.push({ id: chain.id, claimedAt: patch.claimed_at });
                const won = winners ? winners.includes(chain.id) : true;
                return Promise.resolve({ data: won ? { id: chain.id } : null });
              },
            }),
          };
          return api;
        },
      }),
    },
  };
}

const due = (id, extra = {}) => ({ id, claimed_at: null, next_run_at: "2026-09-21T13:55:00Z", ...extra });

describe("claimDueSchedules", () => {
  it("returns nothing when nothing is due", async () => {
    const { client } = mockClient([]);
    expect(await claimDueSchedules(client, { now: NOW })).toEqual([]);
  });

  it("claims each due schedule before handing it back", async () => {
    const { client, attempts } = mockClient([due("a"), due("b")]);
    const claimed = await claimDueSchedules(client, { now: NOW });

    expect(claimed.map((s) => s.id)).toEqual(["a", "b"]);
    expect(attempts).toHaveLength(2);
    // Stamped with the sweep's own time, which is what makes the lease expire.
    expect(attempts[0].claimedAt).toBe(NOW.toISOString());
  });

  it("hands back only the rows this sweeper won", async () => {
    // Two sweeps overlapping: the loser's update matches zero rows, so it gets zero
    // rows back and never runs the analysis the winner is already running.
    const { client } = mockClient([due("a"), due("b"), due("c")], { winners: ["b"] });
    const claimed = await claimDueSchedules(client, { now: NOW });
    expect(claimed.map((s) => s.id)).toEqual(["b"]);
  });

  it("re-claims a row whose lease has expired", async () => {
    // The function that claimed this was killed mid-run. Without expiry the schedule
    // would stay claimed and silently dead for good.
    const stale = new Date(NOW.getTime() - (LEASE_MINUTES + 5) * 60000).toISOString();
    const { client, attempts } = mockClient([due("a", { claimed_at: stale })]);

    const claimed = await claimDueSchedules(client, { now: NOW });
    expect(claimed.map((s) => s.id)).toEqual(["a"]);
    expect(attempts).toHaveLength(1);
  });

  it("surfaces a failed read instead of quietly reporting nothing due", async () => {
    // "Nothing to do" and "the query broke" must never look the same: the sweep is
    // the only thing watching a campaign now.
    const client = {
      from: () => {
        const q = {
          select: () => q, eq: () => q, not: () => q, lte: () => q, or: () => q, order: () => q,
          limit: () => Promise.resolve({ data: null, error: { message: "boom" } }),
        };
        return q;
      },
    };
    await expect(claimDueSchedules(client, { now: NOW })).rejects.toThrow(/boom/);
  });
});
