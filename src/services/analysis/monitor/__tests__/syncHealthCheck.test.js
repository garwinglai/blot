import { describe, it, expect } from "vitest";
import { checkSyncHealth } from "../syncHealthCheck";

// Two max-reads: cron_metrics(run_date) = the sync JOB heartbeat, and
// campaign_metrics_daily(date) = freshest ad data. Route by table name.
function client({ runDate = null, dataDate = null, runError = null, dataError = null } = {}) {
  const make = (payload, error) => {
    const chain = {
      select: () => chain,
      order: () => chain,
      limit: () => chain,
      maybeSingle: () => Promise.resolve({ data: payload, error }),
    };
    return chain;
  };
  return {
    from: (table) =>
      table === "cron_metrics"
        ? make(runDate ? { run_date: runDate } : null, runError)
        : make(dataDate ? { date: dataDate } : null, dataError),
  };
}

const NOW = new Date("2026-07-10T07:30:00Z");

describe("checkSyncHealth", () => {
  it("is healthy when the sync job ran yesterday, even if ad data is old", async () => {
    // The exact idle-account case: cron ran yesterday, but no delivery for 8 days.
    const r = await checkSyncHealth(client({ runDate: "2026-07-09", dataDate: "2026-07-02" }), { now: NOW, staleDays: 2 });
    expect(r.stale).toBe(false); // pipeline healthy — old data is NOT an alarm
    expect(r.runAgeDays).toBe(1);
    expect(r.freshestDate).toBe("2026-07-02");
    expect(r.dataAgeDays).toBe(8);
  });

  it("flags stale when the sync JOB itself stopped running", async () => {
    const r = await checkSyncHealth(client({ runDate: "2026-07-06", dataDate: "2026-07-06" }), { now: NOW, staleDays: 2 });
    expect(r.runAgeDays).toBe(4);
    expect(r.stale).toBe(true);
  });

  it("does NOT page when the cron has never run — no baseline heartbeat", async () => {
    const r = await checkSyncHealth(client({ runDate: null, dataDate: "2026-01-01" }), { now: NOW });
    expect(r.stale).toBe(false);
    expect(r.lastRunDate).toBe(null);
  });

  it("does NOT page on a cron_metrics query error — never cry wolf on our own failure", async () => {
    const r = await checkSyncHealth(client({ runDate: "2026-07-01", runError: { message: "boom" } }), { now: NOW });
    expect(r.stale).toBe(false);
  });

  it("treats exactly at the threshold as still healthy (strictly greater trips)", async () => {
    const r = await checkSyncHealth(client({ runDate: "2026-07-08", dataDate: "2026-07-08" }), { now: NOW, staleDays: 2 });
    expect(r.runAgeDays).toBe(2);
    expect(r.stale).toBe(false);
  });
});
