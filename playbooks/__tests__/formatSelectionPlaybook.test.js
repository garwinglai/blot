import { describe, it, expect } from "vitest";
import {
  CREATIVE_FORMATS,
  FORMAT_MENU,
  formatEligibility,
  clampFormatToEligible,
  renderFormatMenu,
  compactFormatMenu,
} from "../formatSelectionPlaybook";

describe("formatSelectionPlaybook — no prescriptive guidance (LLM decides)", () => {
  it("the menu carries labels + buildability only, no winsWhen/avoidWhen opinions", () => {
    for (const f of CREATIVE_FORMATS) {
      expect(FORMAT_MENU[f]).toHaveProperty("label");
      expect(FORMAT_MENU[f]).toHaveProperty("requires");
      // Deliberately no "when it wins" fields — that judgment is the LLM's.
      expect(FORMAT_MENU[f]).not.toHaveProperty("winsWhen");
      expect(FORMAT_MENU[f]).not.toHaveProperty("avoidWhen");
    }
  });

  it("the render never asserts which format is 'good for' a message", () => {
    const text = renderFormatMenu(formatEligibility({ surface: "analysis", assetCount: 2 })).toLowerCase();
    expect(text).not.toMatch(/best for|good for|use .* when|wins when/);
    expect(text).toMatch(/you choose|your own judgment/);
  });

  it("tells Blot to ASK for the user's own asset before generating (any format)", () => {
    const text = renderFormatMenu(formatEligibility({ surface: "build", hasMotionSource: false }));
    expect(text).toMatch(/ask first/i);
    // Format-specific asks: a clip for video, images for a carousel.
    expect(text.toLowerCase()).toMatch(/clip/);
    expect(text.toLowerCase()).toMatch(/never auto-generate a video or carousel without asking/i);
  });
});

describe("formatSelectionPlaybook — formatEligibility (the honesty gate)", () => {
  it("image is always buildable", () => {
    expect(formatEligibility({ surface: "build" }).image).toBe(true);
    expect(formatEligibility({ surface: "analysis", assetCount: 0 }).image).toBe(true);
  });

  it("video needs a motion source (or AI motion) on any surface", () => {
    expect(formatEligibility({ surface: "build", hasMotionSource: false }).video).toBe(false);
    expect(formatEligibility({ surface: "build", hasMotionSource: true }).video).toBe(true);
    expect(formatEligibility({ surface: "analysis", aiMotionEnabled: true }).video).toBe(true);
  });

  it("gives a reason when video isn't buildable", () => {
    const e = formatEligibility({ surface: "build" });
    expect(e.video).toBe(false);
    expect(e.reasons.video).toMatch(/clip/i);
  });

  it("carousel at BUILD time needs carousel generation (off today) even with assets", () => {
    const e = formatEligibility({ surface: "build", assetCount: 5 });
    expect(e.carousel).toBe(false);
    expect(e.reasons.carousel).toMatch(/editor|generate/i);
    expect(formatEligibility({ surface: "build", assetCount: 5, carouselGenEnabled: true }).carousel).toBe(true);
  });

  it("carousel on the analysis/editor surface just needs >=2 assets", () => {
    expect(formatEligibility({ surface: "analysis", assetCount: 1 }).carousel).toBe(false);
    expect(formatEligibility({ surface: "analysis", assetCount: 2 }).carousel).toBe(true);
    expect(formatEligibility({ surface: "editor", assetCount: 3 }).carousel).toBe(true);
  });
});

describe("formatSelectionPlaybook — clampFormatToEligible (guardrail)", () => {
  const buildEligibility = formatEligibility({ surface: "build", hasMotionSource: false, assetCount: 4 });

  it("keeps a chosen format that's buildable", () => {
    const out = clampFormatToEligible("image", buildEligibility);
    expect(out).toMatchObject({ format: "image", buildable: true, recommended: "image", surface_note: null });
  });

  it("falls back but PRESERVES the choice + a surface note when not buildable", () => {
    const out = clampFormatToEligible("video", buildEligibility);
    expect(out.buildable).toBe(false);
    expect(out.recommended).toBe("video");
    expect(out.format).toBe("image");
    expect(out.surface_note).toMatch(/clip/i);
  });

  it("prefers an eligible carousel fallback over image when available", () => {
    const analysisElig = formatEligibility({ surface: "analysis", hasMotionSource: false, assetCount: 3 });
    const out = clampFormatToEligible("video", analysisElig);
    expect(out.buildable).toBe(false);
    expect(out.format).toBe("carousel");
  });

  it("defaults an unknown choice to image", () => {
    const out = clampFormatToEligible("hologram", buildEligibility);
    expect(out.format).toBe("image");
    expect(out.buildable).toBe(true);
  });
});

describe("formatSelectionPlaybook — renderers", () => {
  it("renderFormatMenu lists every format and marks what's buildable", () => {
    const e = formatEligibility({ surface: "build", hasMotionSource: false, assetCount: 0 });
    const text = renderFormatMenu(e);
    expect(text).toMatch(/BUILD right now: Single image/i);
    expect(text).toMatch(/Needs an asset first/i);
  });

  it("renderFormatMenu without eligibility just lists the menu", () => {
    const text = renderFormatMenu();
    expect(text).toContain("Single image");
    expect(text).not.toMatch(/BUILD right now/i);
  });

  it("compactFormatMenu returns labels only for the requested formats", () => {
    const g = compactFormatMenu(["image", "carousel"]);
    expect(g).toContain(FORMAT_MENU.image.label);
    expect(g).toContain(FORMAT_MENU.carousel.label);
    expect(g).not.toContain(FORMAT_MENU.video.label);
  });
});
