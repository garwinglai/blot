import { describe, it, expect } from "vitest";
import { buildSourceInputsSnapshot } from "../buildSourceInputsSnapshot";

describe("buildSourceInputsSnapshot", () => {
  it("captures all 8 master Section 4 fields", () => {
    const snap = buildSourceInputsSnapshot({
      industry: "Fashion",
      subNiche: "Streetwear",
      businessModel: "ecom_dtc",
      aovCents: 7500,
      marginPercent: 55,
      pixelId: "12345",
      geo: { countries: ["US"], states: [] },
      snapshotAt: "2026-04-30T00:00:00.000Z",
    });
    expect(snap.industry).toBe("Fashion");
    expect(snap.sub_niche).toBe("Streetwear");
    expect(snap.business_model).toBe("ecom_dtc");
    expect(snap.aov_cents).toBe(7500);
    expect(snap.margin_percent).toBe(55);
    expect(snap.pixel_id).toBe("12345");
    expect(snap.geo).toEqual({ countries: ["US"], states: [] });
    expect(snap.snapshot_at).toBe("2026-04-30T00:00:00.000Z");
  });

  it("missing inputs become null (not undefined)", () => {
    const snap = buildSourceInputsSnapshot({});
    expect(snap.industry).toBeNull();
    expect(snap.sub_niche).toBeNull();
    expect(snap.aov_cents).toBeNull();
    expect(snap.margin_percent).toBeNull();
    expect(snap.pixel_id).toBeNull();
  });

  it("defaults snapshot_at to now when omitted", () => {
    const before = Date.now();
    const snap = buildSourceInputsSnapshot({});
    const ts = new Date(snap.snapshot_at).getTime();
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(Date.now() + 100);
  });

  it("normalizes geo with empty arrays when missing", () => {
    expect(buildSourceInputsSnapshot({}).geo).toEqual({ countries: [], states: [] });
    expect(buildSourceInputsSnapshot({ geo: {} }).geo).toEqual({ countries: [], states: [] });
  });
});
