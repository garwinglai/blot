import { describe, it, expect } from "vitest";
import { buildBenchmarks } from "../performanceLogic";

// A benchmark cell with every field populated, so a missing bar means the
// objective branch dropped it rather than the data being absent.
const FULL_BENCH = {
  ctr_pct: 1.0,
  cvr_pct: 2.0,
  cpc_cents: 100,
  cpa_cents: 4000,
  cpl_cents: 1500,
  cpm_cents: 1200,
  roas: 2.0,
};

/**
 * 1000 impressions, 35 clicks of which 20 went to the site, 1 conversion
 * (5% CVR), $10 spend.
 *
 * ⚠️ BOTH CTRs, DELIBERATELY DIFFERENT. The benchmark's `ctr_pct` comes from
 * `ctr_outbound_pct` (Triple Whale 2025) — an OUTBOUND click-through rate — so
 * grading it against all-clicks CTR compares two different metrics. The bar
 * must read the link figure (2.0), never the all-clicks one (3.5).
 */
const INSIGHTS = {
  impressions: 1000,
  reach: 1000,
  clicks: 35,
  ctr: 3.5,
  linkClicks: 20,
  linkCtr: 2.0,
  conversions: 1,
  spend: 1000,
  cpm: 1000,
  purchaseRoas: 3.0,
};

const labels = (objective) =>
  buildBenchmarks({ objective }, INSIGHTS, FULL_BENCH).map((b) => b.label);

describe("buildBenchmarks", () => {
  // Meta's current Ads Manager wording, which is what transform.js hands us.
  it("gives Sales its purchase bars", () => {
    expect(labels("Sales")).toEqual(["Link CTR", "Purchase rate", "ROAS"]);
  });

  it("gives Leads its lead bars", () => {
    expect(labels("Leads")).toEqual(["Link CTR", "Lead conv. rate", "Cost per lead"]);
  });

  // Legacy spellings still on older rows must resolve identically.
  it("treats legacy objective spellings the same", () => {
    expect(labels("Conversions")).toEqual(labels("Sales"));
    expect(labels("Lead Generation")).toEqual(labels("Leads"));
  });

  it("gives Traffic cost per click", () => {
    expect(labels("Traffic")).toEqual(["Link CTR", "Cost per click"]);
  });

  it("gives brand objectives a CPM comparison", () => {
    expect(labels("Awareness")).toEqual(["Link CTR", "CPM"]);
    expect(labels("Engagement")).toEqual(["Link CTR", "CPM"]);
  });

  it("falls back to cost per purchase when the cell has no ROAS", () => {
    const bench = { ...FULL_BENCH, roas: null };
    const bars = buildBenchmarks({ objective: "Sales" }, INSIGHTS, bench);
    expect(bars.map((b) => b.label)).toEqual(["Link CTR", "Purchase rate", "Cost per purchase"]);
  });

  it("skips bars the benchmark cell has no data for", () => {
    const bench = { ...FULL_BENCH, cvr_pct: null, roas: null, cpa_cents: null };
    expect(buildBenchmarks({ objective: "Sales" }, INSIGHTS, bench).map((b) => b.label)).toEqual(["Link CTR"]);
  });

  it("returns nothing when no benchmark resolved", () => {
    expect(buildBenchmarks({ objective: "Sales" }, INSIGHTS, null)).toEqual([]);
  });

  it("scores lower-is-better metrics in the right direction", () => {
    // $10 spend / 1 lead = $10 CPL against a $15 benchmark — cheaper is better.
    const [, , cpl] = buildBenchmarks({ objective: "Leads" }, INSIGHTS, FULL_BENCH);
    expect(cpl.label).toBe("Cost per lead");
    expect(cpl.tone).toBe("good");
    expect(cpl.ratioLabel).toBe("33% ahead");
  });

  it("scores higher-is-better metrics in the right direction", () => {
    // 3.0x ROAS against a 2.0x benchmark.
    const roas = buildBenchmarks({ objective: "Sales" }, INSIGHTS, FULL_BENCH).find((b) => b.label === "ROAS");
    expect(roas.tone).toBe("good");
    expect(roas.ratioLabel).toBe("50% ahead");
  });
});

describe("the CTR bar grades the metric the benchmark measures", () => {
  // ⚠️ THIS USED TO BE clicks / reach. CTR is per IMPRESSION, the clicks were
  // all-clicks, and the benchmark is outbound CTR — so the bar compared three
  // mismatched things at once and the grade meant nothing.
  it("reads Meta's link CTR, not all-clicks and not clicks/reach", () => {
    const ctr = buildBenchmarks({ objective: "Sales" }, INSIGHTS, FULL_BENCH)
      .find((b) => b.label === "Link CTR");
    // linkCtr 2.0 against a 1.0 benchmark. All-clicks (3.5) or clicks/reach
    // (35/1000 = 3.5%) would both have rendered 3.50% here instead.
    expect(ctr.actualDisplay).toBe("2.00%");
    expect(ctr.benchmarkDisplay).toBe("1.00%");
  });
});
