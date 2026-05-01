import { describe, it, expect } from "vitest";
import { evaluate } from "../pixelHealthDerived";

describe("pixelHealthDerived — D1 (master §17)", () => {
  it("returns insufficient_signal below 50 outbound clicks", () => {
    const r = evaluate({ landingPageViews: 30, outboundClicks: 40 });
    expect(r.status).toBe("insufficient_signal");
  });

  it("returns likely_broken when ratio < 30%", () => {
    const r = evaluate({ landingPageViews: 20, outboundClicks: 100 });
    expect(r.status).toBe("likely_broken");
    expect(r.ratio).toBeCloseTo(0.2);
  });

  it("returns may_not_fire_reliably when 30% ≤ ratio < 50%", () => {
    const r = evaluate({ landingPageViews: 40, outboundClicks: 100 });
    expect(r.status).toBe("may_not_fire_reliably");
  });

  it("returns ok when ratio ≥ 50%", () => {
    const r = evaluate({ landingPageViews: 80, outboundClicks: 100 });
    expect(r.status).toBe("ok");
  });

  it("handles zero LPV gracefully", () => {
    const r = evaluate({ landingPageViews: 0, outboundClicks: 100 });
    expect(r.status).toBe("likely_broken");
  });
});
