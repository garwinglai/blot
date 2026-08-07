import { describe, it, expect, vi, beforeEach } from "vitest";

const logged = [];
vi.mock("@/lib/utils/eventLog", () => ({
  logEvent: async (payload) => { logged.push(payload); },
}));

import { recordCronRun, pruneCronHeartbeats, CRON_EVENT_TYPE, HEARTBEAT_RETENTION_DAYS } from "../heartbeat";

beforeEach(() => { logged.length = 0; });

describe("recordCronRun", () => {
  it("records a healthy run as info, tagged with the cron name", async () => {
    await recordCronRun({ name: "sync-metrics", startedAt: Date.now() - 22000, processed: 5 });
    const [row] = logged;
    expect(row.level).toBe("info");
    expect(row.eventType).toBe(CRON_EVENT_TYPE);
    expect(row.context.cron).toBe("sync-metrics");
    expect(row.context.ok).toBe(true);
    expect(row.context.processed).toBe(5);
    expect(row.message).toContain("sync-metrics ok");
    expect(row.message).toContain("5 processed");
  });

  it("writes a heartbeat for an IDLE run — the whole point is that 'nothing to do' and 'never ran' look different", async () => {
    await recordCronRun({ name: "sync-ad-review", startedAt: Date.now() - 40, processed: 0, idle: true });
    const [row] = logged;
    expect(row.level).toBe("info");
    expect(row.context.idle).toBe(true);
    expect(row.message).toContain("idle (nothing to do)");
  });

  it("downgrades per-item failures to warn, not error — the run still did its job for everyone else", async () => {
    await recordCronRun({
      name: "sync-pixel-health",
      startedAt: Date.now() - 100,
      processed: 4,
      errors: [{ userId: "u1", error: "token expired" }],
    });
    const [row] = logged;
    expect(row.level).toBe("warn");
    expect(row.context.error_count).toBe(1);
    expect(row.context.errors).toEqual(["token expired"]);
  });

  it("marks a run that could not do its job at all as an error", async () => {
    await recordCronRun({ name: "sync-metrics", startedAt: Date.now() - 10, ok: false, errors: ["db unreachable"] });
    expect(logged[0].level).toBe("error");
    expect(logged[0].message).toContain("failed");
  });

  it("caps the error samples so a log row can never become a payload", async () => {
    await recordCronRun({
      name: "x",
      startedAt: Date.now(),
      errors: ["a", "b", "c", "d", "e"],
    });
    expect(logged[0].context.errors).toHaveLength(3);
    expect(logged[0].context.error_count).toBe(5); // the true count is still recorded
  });

  it("normalizes whatever shape the caller collected its errors in", async () => {
    await recordCronRun({ name: "x", startedAt: Date.now(), errors: [{ reason: "no window" }, new Error("boom"), "plain"] });
    expect(logged[0].context.errors).toEqual(["no window", "boom", "plain"]);
  });

  it("merges caller details without letting them clobber the identity fields", async () => {
    await recordCronRun({ name: "monitor-campaign-plans", startedAt: Date.now(), processed: 3, details: { tripped: 1, notified: 1 } });
    expect(logged[0].context).toMatchObject({ cron: "monitor-campaign-plans", processed: 3, tripped: 1, notified: 1 });
  });
});

describe("pruneCronHeartbeats", () => {
  function mockClient() {
    const calls = {};
    return {
      calls,
      from(table) {
        calls.table = table;
        return {
          delete: () => ({
            eq: (col, val) => { calls.eq = { col, val }; return {
              lt: (col2, val2) => { calls.lt = { col: col2, val: val2 }; return { error: null }; },
            }; },
          }),
        };
      },
    };
  }

  it("deletes only heartbeat rows past the retention window", async () => {
    const client = mockClient();
    expect(await pruneCronHeartbeats(client)).toBe(true);
    expect(client.calls.table).toBe("event_logs");
    expect(client.calls.eq).toEqual({ col: "event_type", val: CRON_EVENT_TYPE });
    expect(client.calls.lt.col).toBe("created_at");
    const cutoffAgeDays = (Date.now() - Date.parse(client.calls.lt.val)) / 86400000;
    expect(Math.round(cutoffAgeDays)).toBe(HEARTBEAT_RETENTION_DAYS);
  });

  it("never throws — housekeeping must not fail a cron", async () => {
    expect(await pruneCronHeartbeats(null)).toBe(false);
    expect(await pruneCronHeartbeats({ from() { throw new Error("nope"); } })).toBe(false);
  });
});
