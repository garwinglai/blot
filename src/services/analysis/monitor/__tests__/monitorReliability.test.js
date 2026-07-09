import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { pingHeartbeat, alertOps, isDegradedRun } from "../monitorReliability";

describe("isDegradedRun", () => {
  it("is false for a clean or lightly-erroring run", () => {
    expect(isDegradedRun({ processed: 100, errorCount: 0 })).toBe(false);
    expect(isDegradedRun({ processed: 100, errorCount: 2 })).toBe(false); // under the floor of 3
  });

  it("is true when at least 3 errors AND a quarter-plus of the run failed", () => {
    expect(isDegradedRun({ processed: 8, errorCount: 3 })).toBe(true); // 3 >= ceil(2)
    expect(isDegradedRun({ processed: 100, errorCount: 25 })).toBe(true);
    expect(isDegradedRun({ processed: 100, errorCount: 10 })).toBe(false); // 10 < 25
  });
});

describe("pingHeartbeat", () => {
  const OLD = process.env.MONITOR_HEARTBEAT_URL;
  beforeEach(() => vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: true }))));
  afterEach(() => {
    vi.unstubAllGlobals();
    if (OLD === undefined) delete process.env.MONITOR_HEARTBEAT_URL;
    else process.env.MONITOR_HEARTBEAT_URL = OLD;
  });

  it("no-ops (no fetch) when unconfigured", async () => {
    delete process.env.MONITOR_HEARTBEAT_URL;
    const r = await pingHeartbeat({ ok: true });
    expect(r).toEqual({ pinged: false, reason: "unconfigured" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("pings the base URL on success", async () => {
    process.env.MONITOR_HEARTBEAT_URL = "https://hc.example/abc";
    await pingHeartbeat({ ok: true, summary: { processed: 5 } });
    expect(fetch).toHaveBeenCalledWith("https://hc.example/abc", expect.objectContaining({ method: "POST" }));
  });

  it("pings the /fail endpoint on failure", async () => {
    process.env.MONITOR_HEARTBEAT_URL = "https://hc.example/abc/";
    await pingHeartbeat({ ok: false, summary: { error: "boom" } });
    expect(fetch).toHaveBeenCalledWith("https://hc.example/abc/fail", expect.objectContaining({ method: "POST" }));
  });

  it("swallows a fetch error (best-effort)", async () => {
    process.env.MONITOR_HEARTBEAT_URL = "https://hc.example/abc";
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("network"))));
    const r = await pingHeartbeat({ ok: true });
    expect(r).toEqual({ pinged: false, reason: "fetch_error" });
  });
});

describe("alertOps", () => {
  const OLD = process.env.OPS_WEBHOOK_URL;
  beforeEach(() => vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: true }))));
  afterEach(() => {
    vi.unstubAllGlobals();
    if (OLD === undefined) delete process.env.OPS_WEBHOOK_URL;
    else process.env.OPS_WEBHOOK_URL = OLD;
  });

  it("records to console but does not throw when no webhook is set", async () => {
    delete process.env.OPS_WEBHOOK_URL;
    const r = await alertOps("something broke");
    expect(r).toEqual({ alerted: false, reason: "unconfigured" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("posts to the ops webhook when configured", async () => {
    process.env.OPS_WEBHOOK_URL = "https://hooks.example/ops";
    await alertOps("sweep degraded", { context: { errors: 9 } });
    expect(fetch).toHaveBeenCalledWith("https://hooks.example/ops", expect.objectContaining({ method: "POST" }));
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    expect(body.text).toContain("[Blot monitor] sweep degraded");
    expect(body.context).toEqual({ errors: 9 });
  });
});
