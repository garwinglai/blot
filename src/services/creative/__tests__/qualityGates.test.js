import { describe, it, expect, vi, beforeEach } from "vitest";
import { checkContrast } from "../contrastCheck";

vi.mock("../contrastCheck", () => ({
  checkContrast: vi.fn(),
}));

import { runQualityGates } from "../qualityGates";

const makeSpec = (overrides = {}) => ({
  dimensions: { width: 1080, height: 1080 },
  templateKey: "bold_hook_product",
  brandColors: { primary: "#ff0000", secondary: "#ffffff", text: "#1a1a1a" },
  ...overrides,
});

describe("runQualityGates", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    checkContrast.mockResolvedValue({ pass: true, ratio: 7.5, correction: null });
  });

  it("passes when resolution >= 1080 and contrast passes", async () => {
    const result = await runQualityGates(Buffer.alloc(0), makeSpec());
    expect(result.pass).toBe(true);
    expect(result.scores.resolution).toBe(true);
    expect(result.scores.contrast).toBe(7.5);
  });

  it("hard fails when resolution < 1080", async () => {
    const spec = makeSpec({ dimensions: { width: 800, height: 600 } });
    const result = await runQualityGates(Buffer.alloc(0), spec);
    expect(result.pass).toBe(false);
    expect(result.warnings).toContain("Resolution 800x600 below 1080px minimum");
    // checkContrast should not be called when resolution fails
    expect(checkContrast).not.toHaveBeenCalled();
  });

  it("returns corrections array when contrast fails", async () => {
    checkContrast.mockResolvedValue({
      pass: false,
      ratio: 2.1,
      correction: "#ffffff",
    });
    const result = await runQualityGates(Buffer.alloc(0), makeSpec());
    expect(result.corrections).toHaveLength(1);
    expect(result.corrections[0]).toEqual({ type: "textColor", value: "#ffffff" });
    expect(result.warnings.some((w) => w.includes("auto-correcting"))).toBe(true);
  });

  it("handles contrast check throwing an error gracefully", async () => {
    const consoleSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    checkContrast.mockRejectedValue(new Error("canvas broken"));

    const result = await runQualityGates(Buffer.alloc(0), makeSpec());
    expect(result.pass).toBe(true);
    expect(result.scores.contrast).toBeNull();
    expect(consoleSpy).toHaveBeenCalledWith(
      "[qualityGates] Contrast check failed:",
      "canvas broken"
    );
    consoleSpy.mockRestore();
  });

  it("StatHero template gets text area warning", async () => {
    const spec = makeSpec({ templateKey: "stat_hero" });
    const result = await runQualityGates(Buffer.alloc(0), spec);
    expect(result.scores.textArea).toBe("check");
    expect(
      result.warnings.some((w) => w.includes("StatHero"))
    ).toBe(true);
  });

  it("non-StatHero template has ok text area", async () => {
    const result = await runQualityGates(Buffer.alloc(0), makeSpec());
    expect(result.scores.textArea).toBe("ok");
  });

  it("brand color presence check returns true when primary exists", async () => {
    const result = await runQualityGates(Buffer.alloc(0), makeSpec());
    expect(result.scores.brandColor).toBe(true);
  });

  it("brand color presence check returns false when no primary", async () => {
    const spec = makeSpec({ brandColors: {} });
    const result = await runQualityGates(Buffer.alloc(0), spec);
    expect(result.scores.brandColor).toBe(false);
  });

  it("brand color presence check returns false when brandColors is null", async () => {
    const spec = makeSpec({ brandColors: null });
    const result = await runQualityGates(Buffer.alloc(0), spec);
    expect(result.scores.brandColor).toBe(false);
  });
});
