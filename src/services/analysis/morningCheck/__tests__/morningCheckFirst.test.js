import { describe, it, expect, vi } from "vitest";
import { morningCheckFirst, BACKSTOP_DAYS } from "../morningCheckFirst";
import { briefFromContinuity } from "../standingBrief";

const NOW = Date.parse("2026-10-06T14:00:00Z");
const daysAgo = (n) => new Date(NOW - n * 86400000).toISOString();
const ctx = (at) => ({
  priorAnalyses: {
    snapshots: [{ at, verdict: "watch", spend_cents: 50000, cpa_cents: 4200, roas: 1.8 }],
    prior_reads: [{ at, verdict: "watch", headline: "Holding.", written_read: "The read." }],
  },
});
const check = (full_read_needed) => vi.fn(async () => ({ ok: true, check: { morning_note: "All quiet.", what_would_differ: "ROAS fell", full_read_needed } }));

describe("morningCheckFirst", () => {
  it("runs a full read when there is no earlier full read, without calling the model", async () => {
    const run = check(false);
    const r = await morningCheckFirst({}, { priorAnalyses: null }, { now: NOW, run: run });
    expect(r.decision).toBe("full_read");
    expect(run).not.toHaveBeenCalled();
  });

  it("runs a full read once the last one is BACKSTOP_DAYS old", async () => {
    const run = check(false);
    const r = await morningCheckFirst({}, ctx(daysAgo(BACKSTOP_DAYS)), { now: NOW, run: run });
    expect(r.decision).toBe("full_read");
    expect(r.why).toMatch(/safety net/);
    expect(run).not.toHaveBeenCalled();
  });

  it("is quiet only when the check says no full read is needed", async () => {
    const r = await morningCheckFirst({}, ctx(daysAgo(2)), { now: NOW, run: check(false) });
    expect(r.decision).toBe("quiet");
    expect(r.check.morning_note).toBe("All quiet.");
    expect(r.brief.verdict).toBe("watch");
  });

  it("escalates with the check's own reason", async () => {
    const r = await morningCheckFirst({}, ctx(daysAgo(2)), { now: NOW, run: check(true) });
    expect(r).toMatchObject({ decision: "full_read", why: "ROAS fell" });
  });

  it("never treats a failed check as a quiet day", async () => {
    const run = vi.fn(async () => ({ ok: false, error: "timeout" }));
    const r = await morningCheckFirst({}, ctx(daysAgo(1)), { now: NOW, run: run });
    expect(r.decision).toBe("full_read");
    expect(r.why).toMatch(/timeout/);
  });

  it("tells the check how many days have passed", async () => {
    const run = check(false);
    await morningCheckFirst({}, ctx(daysAgo(3)), { now: NOW, run: run });
    expect(run.mock.calls[0][3]).toEqual({ daysSinceBrief: 3 });
  });
});

describe("briefFromContinuity", () => {
  it("carries the last full read and the numbers it was taken on", () => {
    const at = daysAgo(1);
    expect(briefFromContinuity(ctx(at).priorAnalyses)).toEqual({
      read_on: at, verdict: "watch", headline: "Holding.", written_read: "The read.",
      numbers_judged_on: { spend_cents: 50000, cpa_cents: 4200, roas: 1.8 },
      ads_then: [],
    });
  });

  it("carries each ad as it stood, without its image url", () => {
    const ads = [{ ref: "ad:1", name: "Home Demo", status: "ACTIVE", conversions: 13, image_url: "https://x" }];
    expect(briefFromContinuity(ctx(daysAgo(1)).priorAnalyses, ads).ads_then).toEqual([{ ref: "ad:1", name: "Home Demo", status: "ACTIVE", conversions: 13 }]);
  });

  it("is null without a written read", () => {
    expect(briefFromContinuity({ snapshots: [], prior_reads: [] })).toBeNull();
    expect(briefFromContinuity(null)).toBeNull();
  });
});
