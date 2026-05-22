import { describe, it, expect } from "vitest";
import { __test__ } from "../runCampaignSnapshot";

const { sumNum, safeDiv, _aggregateFunnel, _groupBy, _daysSince } = __test__;

describe("snapshot helpers", () => {
  describe("sumNum", () => {
    it("sums numeric keys safely", () => {
      expect(sumNum([{ x: 1 }, { x: 2 }, { x: 3 }], "x")).toBe(6);
    });
    it("treats nulls/strings as 0", () => {
      expect(sumNum([{ x: 5 }, { x: null }, { x: "bad" }, { x: undefined }], "x")).toBe(5);
    });
    it("returns 0 on empty/null array", () => {
      expect(sumNum([], "x")).toBe(0);
      expect(sumNum(null, "x")).toBe(0);
    });
  });

  describe("safeDiv", () => {
    it("returns ratio for positive denom", () => {
      expect(safeDiv(10, 100)).toBe(0.1);
    });
    it("returns null on zero / negative denom", () => {
      expect(safeDiv(10, 0)).toBeNull();
      expect(safeDiv(10, -5)).toBeNull();
    });
  });

  describe("_aggregateFunnel", () => {
    it("sums every funnel field across rows", () => {
      const out = _aggregateFunnel([
        { impressions: 100, link_clicks: 5, purchases: 1 },
        { impressions: 200, link_clicks: 10, purchases: 2 },
      ]);
      expect(out.impressions).toBe(300);
      expect(out.link_clicks).toBe(15);
      expect(out.purchases).toBe(3);
    });
  });

  describe("_groupBy", () => {
    it("groups by key", () => {
      const out = _groupBy([{ k: "a", v: 1 }, { k: "a", v: 2 }, { k: "b", v: 3 }], "k");
      expect(out.a).toHaveLength(2);
      expect(out.b).toHaveLength(1);
    });
    it("skips rows with null key", () => {
      const out = _groupBy([{ k: null, v: 1 }, { k: "a", v: 2 }], "k");
      expect(out.a).toHaveLength(1);
    });
  });

  describe("_daysSince", () => {
    it("returns null for invalid input", () => {
      expect(_daysSince(null)).toBeNull();
      expect(_daysSince("not a date")).toBeNull();
    });
    it("returns days since the iso date", () => {
      const past = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
      expect(_daysSince(past)).toBeGreaterThanOrEqual(4);
      expect(_daysSince(past)).toBeLessThanOrEqual(6);
    });
  });
});
