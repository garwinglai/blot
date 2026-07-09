import { describe, it, expect } from "vitest";
import { checkSyncHealth } from "../syncHealthCheck";

// Stub the freshest-row query chain: .from().select().order().limit().maybeSingle()
function clientWithFreshest(date, { error = null } = {}) {
  const chain = {
    select: () => chain,
    order: () => chain,
    limit: () => chain,
    maybeSingle: () => Promise.resolve({ data: date ? { date } : null, error }),
  };
  return { from: () => chain };
}

const NOW = new Date("2026-07-10T07:30:00Z");

describe("checkSyncHealth", () => {
  it("is healthy when the freshest data is yesterday (normal daily sync)", async () => {
    const r = await checkSyncHealth(clientWithFreshest("2026-07-09"), { now: NOW, staleDays: 2 });
    expect(r).toEqual({ freshestDate: "2026-07-09", ageDays: 1, stale: false });
  });

  it("flags stale when the freshest row is older than the threshold (pipeline stalled)", async () => {
    const r = await checkSyncHealth(clientWithFreshest("2026-07-06"), { now: NOW, staleDays: 2 });
    expect(r.ageDays).toBe(4);
    expect(r.stale).toBe(true);
  });

  it("does NOT page on an empty table — no baseline to be stale against", async () => {
    const r = await checkSyncHealth(clientWithFreshest(null), { now: NOW });
    expect(r).toEqual({ freshestDate: null, ageDays: null, stale: false });
  });

  it("does NOT page on a query error — never cry wolf on our own failure", async () => {
    const r = await checkSyncHealth(clientWithFreshest("2026-07-01", { error: { message: "boom" } }), { now: NOW });
    expect(r.stale).toBe(false);
  });

  it("treats exactly at the threshold as still healthy (strictly greater trips)", async () => {
    const r = await checkSyncHealth(clientWithFreshest("2026-07-08"), { now: NOW, staleDays: 2 });
    expect(r.ageDays).toBe(2);
    expect(r.stale).toBe(false);
  });
});
