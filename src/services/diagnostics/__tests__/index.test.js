import { describe, it, expect } from "vitest";
import { buildDiagnosticServices } from "../index";

describe("buildDiagnosticServices factory (master §17)", () => {
  it("exposes the 7 diagnostic functions", () => {
    const svc = buildDiagnosticServices({ adminClient: {}, userId: "u", campaignId: "c" });
    expect(typeof svc.pixelHealthDerived).toBe("function");
    expect(typeof svc.urlAvailability).toBe("function");
    expect(typeof svc.pageSpeed).toBe("function");
    expect(typeof svc.mobileDesktopSplit).toBe("function");
    expect(typeof svc.pdpAvailability).toBe("function");
    expect(typeof svc.checkoutAvailability).toBe("function");
    expect(typeof svc.inventoryCheck).toBe("function");
  });

  it("does NOT expose D5 vision LLM (master §17 lazy load)", () => {
    const svc = buildDiagnosticServices({ adminClient: {}, userId: "u", campaignId: "c" });
    expect(svc.lpMessageMatchLlm).toBeUndefined();
  });

  it("pixelHealthDerived is invokable + returns master-spec status enum", () => {
    const svc = buildDiagnosticServices({});
    const r = svc.pixelHealthDerived({ landingPageViews: 80, outboundClicks: 100 });
    expect(r.status).toBe("ok");
  });
});
