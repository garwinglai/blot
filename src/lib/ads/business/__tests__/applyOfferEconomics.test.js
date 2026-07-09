import { describe, it, expect } from "vitest";
import { applyOfferToEconomics } from "../applyOfferEconomics";

const AOV = 5000; // $50
const MARGIN = 60; // 60%

describe("applyOfferToEconomics", () => {
  it("passes economics through untouched when there is no offer", () => {
    const r = applyOfferToEconomics({ aovCents: AOV, marginPct: MARGIN, offer: null });
    expect(r.applied).toBe(false);
    expect(r.aov_cents).toBe(AOV);
    expect(r.margin_pct).toBe(MARGIN);
    expect(r.base_margin_pct).toBe(MARGIN);
  });

  it("removes margin points for a percentage discount", () => {
    const r = applyOfferToEconomics({
      aovCents: AOV,
      marginPct: MARGIN,
      offer: { type: "discount_percent", margin_impact_pct_points: 20 },
    });
    expect(r.applied).toBe(true);
    expect(r.margin_pct).toBe(40); // 60 - 20
    expect(r.base_margin_pct).toBe(60); // base preserved
    expect(r.margin_delta_pts).toBe(20);
    expect(r.aov_cents).toBe(AOV); // AOV unchanged
  });

  it("raises AOV for a bundle / free-shipping threshold", () => {
    const r = applyOfferToEconomics({
      aovCents: AOV,
      marginPct: MARGIN,
      offer: { type: "free_shipping_threshold", aov_impact_pct: 15 },
    });
    expect(r.applied).toBe(true);
    expect(r.aov_cents).toBe(5750); // 5000 × 1.15
    expect(r.base_aov_cents).toBe(5000);
    expect(r.aov_delta_pct).toBe(15);
    expect(r.margin_pct).toBe(MARGIN); // margin unchanged
  });

  it("applies both a margin hit and an AOV lift together (a bundle with a discount)", () => {
    const r = applyOfferToEconomics({
      aovCents: AOV,
      marginPct: MARGIN,
      offer: { type: "bundle", margin_impact_pct_points: 10, aov_impact_pct: 20 },
    });
    expect(r.margin_pct).toBe(50);
    expect(r.aov_cents).toBe(6000);
    expect(r.applied).toBe(true);
  });

  it("clamps margin to zero — a fat discount erases contribution but never inverts it", () => {
    const r = applyOfferToEconomics({
      aovCents: AOV,
      marginPct: 30,
      offer: { type: "discount_percent", margin_impact_pct_points: 50 },
    });
    expect(r.margin_pct).toBe(0); // not -20
    expect(r.applied).toBe(true);
  });

  it("treats a zero / missing impact as no change (a lead magnet that only affects messaging)", () => {
    const r = applyOfferToEconomics({
      aovCents: AOV,
      marginPct: MARGIN,
      offer: { type: "lead_magnet", margin_impact_pct_points: 0, aov_impact_pct: null },
    });
    expect(r.applied).toBe(false);
    expect(r.margin_pct).toBe(MARGIN);
  });

  it("passes through when economics are unknown (no AOV or margin resolved yet)", () => {
    const r = applyOfferToEconomics({
      aovCents: null,
      marginPct: null,
      offer: { type: "discount_percent", margin_impact_pct_points: 20 },
    });
    expect(r.applied).toBe(false);
    expect(r.aov_cents).toBeNull();
    expect(r.margin_pct).toBeNull();
  });

  it("ignores non-numeric impact values defensively", () => {
    const r = applyOfferToEconomics({
      aovCents: AOV,
      marginPct: MARGIN,
      offer: { type: "discount_percent", margin_impact_pct_points: "twenty" },
    });
    expect(r.applied).toBe(false);
    expect(r.margin_pct).toBe(MARGIN);
  });
});
