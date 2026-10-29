/**
 * A paused winner has to be recognisable as a winner: idle ads carry their all-time numbers.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// A plain function, not vi.fn: vitest 2 reports a spy's rejection as the test's error even when
// the code under test catches it.
let impl = async () => null;
const calls = [];
vi.mock("@/services/meta/ads/read", () => ({ getAdInsights: (...a) => { calls.push(a); return impl(...a); } }));

const { allTimeOf, attachIdleAdHistory } = await import("../idleAdHistory");

const raw = { spend: "1200.50", impressions: "90000", inline_link_click_ctr: "1.8", actions: [{ action_type: "purchase", value: "48" }] };

describe("allTimeOf", () => {
  it("reads spend, results and cost per result the way live ads are read", () => {
    const t = allTimeOf(raw, "OUTCOME_SALES");
    expect(t.spend_cents).toBe(120050);
    expect(t.results).toBe(48);
    expect(t.cost_per_result_cents).toBe(2501);
    expect(t.link_ctr_pct).toBe(1.8);
  });

  it("is null for an ad that never spent", () => {
    expect(allTimeOf({ spend: "0" }, "OUTCOME_SALES")).toBeNull();
    expect(allTimeOf(null, "OUTCOME_SALES")).toBeNull();
  });
});

describe("attachIdleAdHistory", () => {
  beforeEach(() => { calls.length = 0; });

  it("asks Meta only about the ads that did not spend in the window", async () => {
    impl = async () => raw;
    const ads = [{ id: "LIVE", spend: 5000 }, { id: "PAUSED", spend: 0 }];
    const out = await attachIdleAdHistory("tok", ads, { range: { datePreset: "maximum" }, objective: "OUTCOME_SALES" });
    expect(calls).toEqual([["tok", "PAUSED", { datePreset: "maximum" }]]);
    expect(out[0].allTime).toBeUndefined();
    expect(out[1].allTime.results).toBe(48);
  });

  it("fails open when Meta errors", async () => {
    impl = async () => { throw new Error("throttled"); };
    const ads = [{ id: "PAUSED", spend: 0 }];
    const out = await attachIdleAdHistory("tok", ads, { range: { datePreset: "maximum" } });
    expect(out).toEqual(ads);
  });
});
