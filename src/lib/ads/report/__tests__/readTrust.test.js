/**
 * The drawn blocks judge only what the data can carry. Shaped on the real blot.dev lead campaign
 * of Oct 8, 2026: 197 impressions, 3 clicks, 2 page views, 5 leads.
 */
import { describe, it, expect } from "vitest";
import { readTrust } from "../readTrust";
import { readReportFunnel } from "../readReportFunnel";
import { readReportSignals } from "../readReportSignals";
import { readReportMoney } from "../readReportMoney";

const STAGES = [
  { key: "impressions", rate: null, count: 197, label: "Impressions" },
  { key: "clicks", rate: 0.0152, count: 3, label: "Clicks", rateKey: "ctr" },
  { key: "landing_page_views", rate: 0.667, count: 2, label: "Landing page views", rateKey: "lpv_per_click" },
  { key: "leads", rate: 2.5, count: 5, label: "Leads", rateKey: "lead_per_lpv", more_than_inflow: true },
];
const METRICS = [
  { key: "cpm", label: "CPM", unit: "cents", low: 1450, high: 3100, position: "above", your_value: 12543, lower_is_better: true },
  { key: "ctr", label: "Click rate (CTR)", unit: "pct", low: 0.55, high: 1.55, position: "in_range", your_value: 1.52, lower_is_better: false },
  { key: "result_rate", label: "Lead rate (CVR)", unit: "pct", low: 4.5, high: 15, position: "above", your_value: 166.67, lower_is_better: false },
];
const OCT8 = {
  funnel: { stages: STAGES },
  benchmarks: { metrics: METRICS },
  economics: { spend_cents: 2471, results: 5, result_cost_cents: 494, low_confidence: true },
  plausibility: { flags: [{ what: "at least as many leads as clicks" }] },
  significance: { projection: { delivery: { readable: false, days_to_go: 2 }, economics: { readable: false, days_to_go: 1 } } },
};
// The same campaign once delivery has settled and the counts agree.
const SETTLED = { ...OCT8, plausibility: null, significance: { projection: { delivery: { readable: true }, economics: { readable: true } } } };

describe("what the report may judge", () => {
  it("reads both halves off the fact sheet", () => {
    expect(readTrust(OCT8)).toEqual({ deliveryReadable: false, resultsReadable: false, deliveryDays: 2, countsDisagree: "at least as many leads as clicks" });
    expect(readTrust({})).toMatchObject({ deliveryReadable: true, resultsReadable: true, countsDisagree: null });
  });

  it("never prints a funnel rate over 100%", () => {
    const leads = readReportFunnel(OCT8).rows.at(-1);
    expect(leads).toMatchObject({ ratePct: null, overflow: true, standing: null });
  });

  it("grades no funnel step on 197 impressions, and says why under the table", () => {
    const read = readReportFunnel(OCT8);
    expect(read.rows.every((r) => r.standing == null)).toBe(true);
    expect(read.caution).toMatch(/don't add up: at least as many leads as clicks/);
  });

  it("says when it will be readable once the counts agree", () => {
    const thin = { ...OCT8, plausibility: null };
    expect(readReportFunnel(thin).caution).toBe("Too early to compare with normal. About 2 more days of delivery.");
  });

  it("files nothing under working or needs-work while the data is thin", () => {
    // This is the screenshot: "Lead rate 166.67%" under Working well.
    expect(readReportSignals(OCT8)).toBeNull();
  });

  it("treats in_range as normal once delivery settles", () => {
    // The 1.52% click rate sits inside 0.55% to 1.55% and used to land in Needs adjustment.
    const read = readReportSignals(SETTLED);
    expect(read.needsWork.map((m) => m.key)).toEqual(["cpm"]);
    expect(read.working.map((m) => m.key)).toEqual(["result_rate"]);
  });

  it("keeps result rates out while the counts contradict each other, however much delivery there is", () => {
    const read = readReportSignals({ ...SETTLED, plausibility: OCT8.plausibility });
    expect(read.working).toEqual([]);
    expect(read.needsWork.map((m) => m.key)).toEqual(["cpm"]);
  });

  it("tells the money block the cost per result is not reliable", () => {
    expect(readReportMoney(OCT8).countsDisagree).toBe(true);
    expect(readReportMoney(SETTLED).countsDisagree).toBe(false);
  });
});
