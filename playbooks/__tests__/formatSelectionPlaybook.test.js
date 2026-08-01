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
    expect(text.toLowerCase()).toMatch(/clip/);
    expect(text).toMatch(/never promise a format or asset path you can't fulfill/i);
  });

  it("does NOT offer to animate/generate a video when video isn't buildable (no over-promise)", () => {
    // Flags off, no clip → video not buildable. Blot must NOT offer to animate.
    const text = renderFormatMenu(formatEligibility({ surface: "build", hasMotionSource: false, aiMotionEnabled: false }));
    expect(text).toMatch(/CANNOT generate a video right now/i);
    expect(text).toMatch(/clip is the ONLY way/i);
  });

  it("routes a buildable video through build_campaign, NOT the standalone reel tool", () => {
    const text = renderFormatMenu(formatEligibility({ surface: "build", aiMotionEnabled: true }));
    expect(text).toMatch(/call build_campaign/i);
    expect(text).toMatch(/do NOT use generate_reel/i);
  });

  it("never promises to assemble the user's own images into a carousel at build", () => {
    const on = renderFormatMenu(formatEligibility({ surface: "build", carouselGenEnabled: true, assetCount: 3 }));
    const off = renderFormatMenu(formatEligibility({ surface: "build", carouselGenEnabled: false }));
    expect(on).toMatch(/GENERATE the cards/i);
    expect(on).toMatch(/don't promise to assemble the user's own images/i);
    expect(off).toMatch(/CANNOT auto-generate a carousel here yet/i);
    expect(off).toMatch(/Do NOT promise to assemble their images/i);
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

  it("carousel at BUILD is gated ONLY by the generator flag, not by asset count", () => {
    // Flag off → not buildable regardless of assets.
    expect(formatEligibility({ surface: "build", assetCount: 5 }).carousel).toBe(false);
    expect(formatEligibility({ surface: "build", assetCount: 5 }).reasons.carousel).toMatch(/editor|generate/i);
    // Flag on → buildable even with ZERO shared assets: cards are GENERATED from
    // the product seed (the dogfood bug: assetCount=0 wrongly blocked it).
    expect(formatEligibility({ surface: "build", assetCount: 0, carouselGenEnabled: true }).carousel).toBe(true);
    expect(formatEligibility({ surface: "build", carouselGenEnabled: true }).carousel).toBe(true);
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
  it("renderFormatMenu lists every format with its buildable-or-not line", () => {
    const e = formatEligibility({ surface: "build", hasMotionSource: false, assetCount: 0 });
    const text = renderFormatMenu(e);
    expect(text).toMatch(/- Single image:/);
    expect(text).toMatch(/- Video:/);
    expect(text).toMatch(/- Carousel:/);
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
