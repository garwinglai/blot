import { describe, it, expect } from "vitest";
import { CI_FLOOR_TABLE, passesCiFloor, ciFloorFor } from "../sampleSizeGates";

describe("CI_FLOOR_TABLE", () => {
  it("matches master §6 verbatim — smb tier (±10%)", () => {
    expect(CI_FLOOR_TABLE.hook_rate_pct.smb).toBe(300);
    expect(CI_FLOOR_TABLE.ctr_pct.smb).toBe(500);
    expect(CI_FLOOR_TABLE.lpv_rate_pct.smb).toBe(100);
    expect(CI_FLOOR_TABLE.atc_per_lpv_pct.smb).toBe(50);
    expect(CI_FLOOR_TABLE.purchase_per_atc_pct.smb).toBe(25);
  });

  it("matches master §6 verbatim — tight tier (±3%)", () => {
    expect(CI_FLOOR_TABLE.hook_rate_pct.tight).toBe(3000);
    expect(CI_FLOOR_TABLE.ctr_pct.tight).toBe(5000);
    expect(CI_FLOOR_TABLE.lpv_rate_pct.tight).toBe(1000);
    expect(CI_FLOOR_TABLE.atc_per_lpv_pct.tight).toBe(500);
    expect(CI_FLOOR_TABLE.purchase_per_atc_pct.tight).toBe(200);
  });

  it("table is frozen", () => {
    expect(() => {
      CI_FLOOR_TABLE.hook_rate_pct = { smb: 1 };
    }).toThrow();
  });
});

describe("passesCiFloor", () => {
  it("smb tier — exactly at floor passes", () => {
    expect(passesCiFloor({ metric: "ctr_pct", denomCount: 500 })).toBe(true);
    expect(passesCiFloor({ metric: "purchase_per_atc_pct", denomCount: 25 })).toBe(true);
  });

  it("smb tier — one below floor fails", () => {
    expect(passesCiFloor({ metric: "ctr_pct", denomCount: 499 })).toBe(false);
    expect(passesCiFloor({ metric: "purchase_per_atc_pct", denomCount: 24 })).toBe(false);
  });

  it("tight tier uses higher floor", () => {
    expect(passesCiFloor({ metric: "ctr_pct", denomCount: 500, tier: "tight" })).toBe(false);
    expect(passesCiFloor({ metric: "ctr_pct", denomCount: 5000, tier: "tight" })).toBe(true);
  });

  it("unknown metric → false", () => {
    expect(passesCiFloor({ metric: "fake_metric", denomCount: 1e9 })).toBe(false);
  });

  it("non-numeric / NaN / null denominator → false", () => {
    expect(passesCiFloor({ metric: "ctr_pct", denomCount: null })).toBe(false);
    expect(passesCiFloor({ metric: "ctr_pct", denomCount: undefined })).toBe(false);
    expect(passesCiFloor({ metric: "ctr_pct", denomCount: NaN })).toBe(false);
    expect(passesCiFloor({ metric: "ctr_pct", denomCount: "500" })).toBe(false);
  });

  it("zero denom never passes", () => {
    for (const metric of Object.keys(CI_FLOOR_TABLE)) {
      expect(passesCiFloor({ metric, denomCount: 0 })).toBe(false);
    }
  });

  it("default tier is smb", () => {
    // 500 ≥ 500 (smb) but < 5000 (tight); default-tier pass confirms smb default
    expect(passesCiFloor({ metric: "ctr_pct", denomCount: 500 })).toBe(true);
  });
});

describe("ciFloorFor", () => {
  it("returns the smb floor by default", () => {
    expect(ciFloorFor("ctr_pct")).toBe(500);
    expect(ciFloorFor("hook_rate_pct")).toBe(300);
  });

  it("returns the tight floor when requested", () => {
    expect(ciFloorFor("ctr_pct", "tight")).toBe(5000);
  });

  it("returns null for unknown metric", () => {
    expect(ciFloorFor("fake_metric")).toBe(null);
  });
});
