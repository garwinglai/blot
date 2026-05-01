import { describe, it, expect } from "vitest";
import { check } from "../mobileDesktopSplit";

function makeAdmin(rows) {
  return {
    from() {
      const builder = {
        _filters: {},
        select() { return builder; },
        eq() { return builder; },
        gte() { return builder; },
        async then(resolve) { resolve({ data: rows, error: null }); },
      };
      return builder;
    },
  };
}

describe("mobileDesktopSplit — D4 (master §17)", () => {
  it("skips on missing inputs", async () => {
    expect(await check({})).toEqual({ status: "skipped", reason: "missing_inputs" });
  });

  it("returns no_data when breakdowns table empty", async () => {
    const r = await check({ adminClient: makeAdmin([]), userId: "u", campaignId: "c" });
    expect(r.status).toBe("no_data");
  });

  it("aggregates per device + computes CTR/CVR", async () => {
    const rows = [
      { breakdown_value: "mobile",  impressions: 1000, clicks: 30, conversions: 1 },
      { breakdown_value: "mobile",  impressions: 1000, clicks: 20, conversions: 0 },
      { breakdown_value: "desktop", impressions: 500,  clicks: 10, conversions: 1 },
    ];
    const r = await check({ adminClient: makeAdmin(rows), userId: "u", campaignId: "c" });
    expect(r.status).toBe("ok");
    expect(r.devices.mobile.impressions).toBe(2000);
    expect(r.devices.mobile.clicks).toBe(50);
    expect(r.devices.mobile.ctr_pct).toBeCloseTo(2.5);
    expect(r.devices.mobile.cvr_pct).toBeCloseTo(2.0);
    expect(r.devices.desktop.ctr_pct).toBeCloseTo(2.0);
  });
});
