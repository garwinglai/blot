import { describe, it, expect } from "vitest";
import { computeSpendShare } from "../computeSpendShare";

function today(offset = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - offset);
  return d.toISOString().split("T")[0];
}

describe("computeSpendShare", () => {
  it("returns empty Map on empty input", () => {
    expect(computeSpendShare({ adRows: [] }).size).toBe(0);
    expect(computeSpendShare({ adRows: null }).size).toBe(0);
    expect(computeSpendShare({}).size).toBe(0);
  });

  it("ad with 50% of spend → 50%", () => {
    const rows = [
      { ad_id: "a1", date: today(0), spend_cents: 5000 },
      { ad_id: "a2", date: today(0), spend_cents: 5000 },
    ];
    const m = computeSpendShare({ adRows: rows });
    expect(m.get("a1")).toBeCloseTo(50);
    expect(m.get("a2")).toBeCloseTo(50);
  });

  it("ad with 0 spend → 0%", () => {
    const rows = [
      { ad_id: "a1", date: today(0), spend_cents: 9000 },
      { ad_id: "a2", date: today(0), spend_cents: 1000 },
      { ad_id: "a3", date: today(0), spend_cents: 0 },
    ];
    const m = computeSpendShare({ adRows: rows });
    expect(m.get("a1")).toBeCloseTo(90);
    expect(m.get("a2")).toBeCloseTo(10);
    expect(m.get("a3")).toBeCloseTo(0);
  });

  it("campaign with 0 total spend → all ads 0%, no NaN", () => {
    const rows = [
      { ad_id: "a1", date: today(0), spend_cents: 0 },
      { ad_id: "a2", date: today(0), spend_cents: 0 },
    ];
    const m = computeSpendShare({ adRows: rows });
    expect(m.get("a1")).toBe(0);
    expect(m.get("a2")).toBe(0);
  });

  it("3-day default rolling window — drops day 4+", () => {
    const rows = [
      { ad_id: "a1", date: today(0), spend_cents: 1000 },
      { ad_id: "a1", date: today(1), spend_cents: 1000 },
      { ad_id: "a1", date: today(5), spend_cents: 99999 },
      { ad_id: "a2", date: today(0), spend_cents: 1000 },
    ];
    const m = computeSpendShare({ adRows: rows });
    // a1 gets 2 days * 1000 = 2000, a2 gets 1000, total = 3000
    expect(m.get("a1")).toBeCloseTo(66.67, 1);
    expect(m.get("a2")).toBeCloseTo(33.33, 1);
  });

  it("custom windowDays: 7 includes more history", () => {
    const rows = [
      { ad_id: "a1", date: today(0), spend_cents: 1000 },
      { ad_id: "a1", date: today(5), spend_cents: 5000 },
      { ad_id: "a2", date: today(0), spend_cents: 1000 },
    ];
    const m = computeSpendShare({ adRows: rows, windowDays: 7 });
    // a1: 1000 + 5000 = 6000; a2: 1000; total: 7000
    expect(m.get("a1")).toBeCloseTo(85.71, 1);
    expect(m.get("a2")).toBeCloseTo(14.29, 1);
  });

  it("multi-day rollup matches manual sum", () => {
    const rows = [
      { ad_id: "a1", date: today(0), spend_cents: 200 },
      { ad_id: "a1", date: today(1), spend_cents: 300 },
      { ad_id: "a1", date: today(2), spend_cents: 500 },
      { ad_id: "a2", date: today(0), spend_cents: 1000 },
    ];
    const m = computeSpendShare({ adRows: rows });
    // a1: 1000, a2: 1000, total: 2000 -> 50/50
    expect(m.get("a1")).toBeCloseTo(50);
    expect(m.get("a2")).toBeCloseTo(50);
  });

  it("rows with missing ad_id or date are skipped", () => {
    const rows = [
      { ad_id: "a1", date: today(0), spend_cents: 100 },
      { ad_id: null, date: today(0), spend_cents: 9999 },
      { ad_id: "a2", date: null, spend_cents: 9999 },
      { ad_id: "a2", date: today(0), spend_cents: 100 },
    ];
    const m = computeSpendShare({ adRows: rows });
    expect(m.size).toBe(2);
    expect(m.get("a1")).toBeCloseTo(50);
    expect(m.get("a2")).toBeCloseTo(50);
  });
});
