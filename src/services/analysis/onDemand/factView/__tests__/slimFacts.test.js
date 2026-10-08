import { describe, it, expect } from "vitest";
import { slimFactsForPrompt, zeroFilledDaily } from "../slimFacts";

const day = (date, spend) => ({ date, spend_cents: spend, impressions: 10, clicks: 1, results: 0, roas: 0 });

describe("zeroFilledDaily", () => {
  it("writes the days Meta did not return as zero, up to yesterday", () => {
    const out = zeroFilledDaily([day("2026-10-01", 900), day("2026-10-03", 800)], "2026-10-05");
    expect(out.map((r) => [r.date, r.spend_cents])).toEqual([
      ["2026-10-01", 900], ["2026-10-02", 0], ["2026-10-03", 800], ["2026-10-04", 0], ["2026-10-05", 0],
    ]);
  });
  it("no rows stays no rows", () => expect(zeroFilledDaily([], "2026-10-05")).toEqual([]));
});

describe("slimFactsForPrompt", () => {
  const facts = {
    status: "ok", campaign_state: "live", recency: { delivering_now: true, last_delivery_date: "2026-10-03" },
    measurement: { trust: "reliable", fix: "x", state: "ok", fires_28d: 520 },
    economics: { results: 3, cpa_cents: 5000, beats_goal: true, profitable: null },
    daily_series: [day("2026-10-03", 900)],
    ads: [{ ref: "ad:0", name: "Live", spend: 500, effectiveStatus: "ACTIVE", id: "1", accountId: "2" },
      { ref: "ad:1", name: "Paused winner", spend: 0, effectiveStatus: "PAUSED", createdTime: "2026-08-10T10:00:00-0700" }],
  };
  const slim = slimFactsForPrompt(facts, { yesterday: "2026-10-05" });

  it("drops our verdicts and keeps the measurements", () => {
    expect(slim.status).toBeUndefined();
    expect(slim.campaign_state).toBeUndefined();
    expect(slim.measurement).toEqual({ state: "ok", fires_28d: 520 });
    expect(slim.economics).toEqual({ results: 3, cpa_cents: 5000 });
    expect(slim.last_delivery_date).toBe("2026-10-03");
  });
  it("shows the stall as zero days", () => expect(slim.daily.map((r) => r.spend_cents)).toEqual([900, 0, 0]));
  it("keeps idle ads as names only", () => {
    expect(slim.ads).toEqual([{ ref: "ad:0", name: "Live", spend: 500, effectiveStatus: "ACTIVE", created: null }]);
    expect(slim.ads_without_spend_in_window).toEqual([{ ref: "ad:1", name: "Paused winner", status: "PAUSED", created: "2026-08-10" }]);
  });
});
