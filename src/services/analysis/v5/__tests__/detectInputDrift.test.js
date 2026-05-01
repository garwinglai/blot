import { describe, it, expect } from "vitest";
import { detectInputDrift } from "../detectInputDrift";

const baseSnap = {
  industry: "skincare",
  sub_niche: "anti_aging",
  business_model: "ecom_dtc",
  aov_cents: 7500,
  margin_percent: 65,
  pixel_id: "px_111",
  geo: { countries: ["US"], states: [] },
};

describe("detectInputDrift — master §4", () => {
  it("no drift when snapshot equals current", () => {
    const r = detectInputDrift({ snapshot: baseSnap, current: { ...baseSnap } });
    expect(r.drifted).toBe(false);
    expect(r.affectedDimensions).toEqual([]);
  });

  it("detects industry change", () => {
    const r = detectInputDrift({ snapshot: baseSnap, current: { ...baseSnap, industry: "supplements" } });
    expect(r.drifted).toBe(true);
    expect(r.affectedDimensions).toContain("industry");
  });

  it("detects sub_niche change", () => {
    const r = detectInputDrift({ snapshot: baseSnap, current: { ...baseSnap, sub_niche: "acne" } });
    expect(r.affectedDimensions).toContain("sub_niche");
  });

  it("detects aov_cents override change", () => {
    const r = detectInputDrift({ snapshot: baseSnap, current: { ...baseSnap, aov_cents: 9000 } });
    expect(r.affectedDimensions).toContain("aov_cents");
  });

  it("detects margin_percent change", () => {
    const r = detectInputDrift({ snapshot: baseSnap, current: { ...baseSnap, margin_percent: 50 } });
    expect(r.affectedDimensions).toContain("margin_percent");
  });

  it("detects pixel_id reconnect (new pixel)", () => {
    const r = detectInputDrift({ snapshot: baseSnap, current: { ...baseSnap, pixel_id: "px_222" } });
    expect(r.affectedDimensions).toContain("pixel_id");
  });

  it("detects geo countries change", () => {
    const r = detectInputDrift({ snapshot: baseSnap, current: { ...baseSnap, geo: { countries: ["US", "CA"], states: [] } } });
    expect(r.affectedDimensions).toContain("geo");
  });

  it("geo arrays are order-insensitive", () => {
    const r = detectInputDrift({
      snapshot: { ...baseSnap, geo: { countries: ["US", "CA"], states: [] } },
      current: { ...baseSnap, geo: { countries: ["CA", "US"], states: [] } },
    });
    expect(r.drifted).toBe(false);
  });

  it("returns drifted with multi-dim list when several fields changed", () => {
    const r = detectInputDrift({ snapshot: baseSnap, current: { ...baseSnap, industry: "x", aov_cents: 999 } });
    expect(r.affectedDimensions.sort()).toEqual(["aov_cents", "industry"]);
  });

  it("treats null snapshot as not-drifted (defensive — analyzer skips this branch when no snapshot)", () => {
    expect(detectInputDrift({ snapshot: null, current: baseSnap }).drifted).toBe(false);
  });
});
