/**
 * Two lists, and one rule that decides which list a metric lands in.
 */
import { describe, it, expect } from "vitest";
import { readReportSignals } from "../readReportSignals";

const FACTS = {
  benchmarks: {
    metrics: [
      { key: "cpm", label: "Cost per 1,000 views (CPM)", low: 850, high: 2100, unit: "cents", position: "above", your_value: 15590, lower_is_better: true },
      { key: "ctr", label: "Click rate (CTR)", low: 0.6, high: 1.7, unit: "pct", position: "above", your_value: 2.84, lower_is_better: false },
      { key: "result_rate", label: "Lead rate (CVR)", low: 2.5, high: 11, unit: "pct", position: "below", your_value: 1.59, lower_is_better: false },
    ],
  },
};

describe("readReportSignals", () => {
  it("reads 'above' as good or bad depending on the metric", () => {
    /**
     * ⚠️ THE ONE MISTAKE THAT MATTERS. Both CPM and click rate are "above" their band. Reading
     * position alone would congratulate the owner for paying five times the going rate to be
     * seen, right next to the real compliment.
     */
    const { working, needsWork } = readReportSignals(FACTS);
    expect(working.map((w) => w.key)).toEqual(["ctr"]);
    expect(needsWork.map((w) => w.key)).toEqual(["cpm", "result_rate"]);
  });

  it("puts the figure and the band in each line, each in its own unit", () => {
    const { working, needsWork } = readReportSignals(FACTS);
    expect(working[0]).toMatchObject({ value: "2.84%", band: "0.6% to 1.7%" });
    // Cents, not percent: this is the formatting slip that renders a $155.90 CPM as 15590%.
    expect(needsWork[0]).toMatchObject({ value: "$155.90", band: "$8.50 to $21.00" });
  });

  it("says nothing about a metric sitting inside its band", () => {
    // "Normal" is not news in either direction, and listing it crowds out what is.
    const within = { benchmarks: { metrics: [{ key: "ctr", position: "within", your_value: 1.2, unit: "pct", low: 0.6, high: 1.7 }] } };
    expect(readReportSignals(within)).toBeNull();
  });

  it("adds the funnel leak that no published band covers", () => {
    const leaking = {
      ...FACTS,
      funnel: { page_arrival: { worse_than_expected: true, excess_lost: 104, expected_pct: 6 } },
    };
    const { needsWork } = readReportSignals(leaking);
    expect(needsWork.at(-1)).toMatchObject({ key: "page_arrival", value: "104 lost", band: "94% normally arrive" });
  });

  it("stays quiet when a normal loss is the only thing to report", () => {
    const fine = { ...FACTS, funnel: { page_arrival: { worse_than_expected: false, excess_lost: 0 } } };
    expect(readReportSignals(fine).needsWork.some((n) => n.key === "page_arrival")).toBe(false);
  });

  it("draws nothing when nothing has a band", () => {
    expect(readReportSignals(null)).toBeNull();
    expect(readReportSignals({ benchmarks: { metrics: [] } })).toBeNull();
  });
});
