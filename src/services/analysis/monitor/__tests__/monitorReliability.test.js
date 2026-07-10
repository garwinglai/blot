import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Email is the primary ops channel — stub it so tests don't hit Resend.
vi.mock("@/services/email/resend", () => ({
  sendOpsAlertEmail: vi.fn(() => Promise.resolve({ success: true })),
}));
// Event-log persistence is a side effect — stub so tests don't hit the DB.
vi.mock("@/lib/utils/eventLog", () => ({ logEvent: vi.fn(() => Promise.resolve()) }));

import { pingHeartbeat, alertOps, isDegradedRun } from "../monitorReliability";
import { sendOpsAlertEmail } from "@/services/email/resend";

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
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: true })));
    sendOpsAlertEmail.mockClear();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    if (OLD === undefined) delete process.env.OPS_WEBHOOK_URL;
    else process.env.OPS_WEBHOOK_URL = OLD;
  });

  it("emails the team even when no chat webhook is set", async () => {
    delete process.env.OPS_WEBHOOK_URL;
    const r = await alertOps("something broke", { context: { code: 1 } });
    expect(sendOpsAlertEmail).toHaveBeenCalledWith({ message: "something broke", context: { code: 1 }, source: "monitor" });
    expect(r).toEqual({ alerted: true, emailed: true });
    expect(fetch).not.toHaveBeenCalled(); // no webhook mirror configured
  });

  it("also mirrors to the ops webhook when one is configured", async () => {
    process.env.OPS_WEBHOOK_URL = "https://hooks.example/ops";
    await alertOps("sweep degraded", { context: { errors: 9 } });
    expect(sendOpsAlertEmail).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith("https://hooks.example/ops", expect.objectContaining({ method: "POST" }));
    const body = JSON.parse(fetch.mock.calls[0][1].body);
    expect(body.text).toContain("[Blot monitor] sweep degraded");
    expect(body.context).toEqual({ errors: 9 });
  });

  it("still reports emailed:false (best-effort) when email send fails", async () => {
    delete process.env.OPS_WEBHOOK_URL;
    sendOpsAlertEmail.mockResolvedValueOnce({ success: false });
    const r = await alertOps("mail down");
    expect(r).toEqual({ alerted: false, emailed: false });
  });
});
