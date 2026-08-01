import { describe, it, expect } from "vitest";
import {
  CREATIVE_FORMATS,
  FORMAT_RULES,
  formatEligibility,
  clampFormatToEligible,
  renderFormatPlaybook,
  compactFormatGuidance,
} from "../formatSelectionPlaybook";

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
    expect(e.reasons.video).toMatch(/no motion source/i);
  });

  it("carousel at BUILD time needs carousel generation (off today) even with assets", () => {
    // The core honesty gate: the cohort generator makes single images, so
    // carousel is NOT auto-buildable at build time no matter how many assets.
    const e = formatEligibility({ surface: "build", assetCount: 5 });
    expect(e.carousel).toBe(false);
    expect(e.reasons.carousel).toMatch(/generation not available|editor/i);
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

  it("keeps a recommended format that's buildable", () => {
    const out = clampFormatToEligible("image", buildEligibility);
    expect(out).toMatchObject({ format: "image", buildable: true, recommended: "image", surface_note: null });
  });

  it("falls back but PRESERVES the recommendation + a surface note when not buildable", () => {
    // Wants video at build time with no clip → build image, but don't lose the
    // recommendation (HITL should surface "share a clip").
    const out = clampFormatToEligible("video", buildEligibility);
    expect(out.buildable).toBe(false);
    expect(out.recommended).toBe("video");
    expect(out.format).toBe("image");
    expect(out.surface_note).toMatch(/motion source/i);
  });

  it("prefers an eligible carousel fallback over image when available", () => {
    const analysisElig = formatEligibility({ surface: "analysis", hasMotionSource: false, assetCount: 3 });
    const out = clampFormatToEligible("video", analysisElig);
    expect(out.buildable).toBe(false);
    expect(out.format).toBe("carousel"); // carousel eligible here, better than image
  });

  it("defaults an unknown recommendation to image", () => {
    const out = clampFormatToEligible("hologram", buildEligibility);
    expect(out.format).toBe("image");
    expect(out.buildable).toBe(true);
  });
});

describe("formatSelectionPlaybook — renderFormatPlaybook", () => {
  it("lists every format and marks what's buildable on the surface", () => {
    const e = formatEligibility({ surface: "build", hasMotionSource: false, assetCount: 0 });
    const text = renderFormatPlaybook(e);
    for (const f of CREATIVE_FORMATS) expect(text).toContain(FORMAT_RULES[f].label);
    expect(text).toMatch(/BUILD right now: image/i);
    expect(text).toMatch(/Not auto-buildable here/i);
  });

  it("renders without an eligibility object (pure guidance)", () => {
    const text = renderFormatPlaybook();
    expect(text).toContain("Single image");
    expect(text).not.toMatch(/BUILD right now/i);
  });
});

describe("formatSelectionPlaybook — compactFormatGuidance (tool descriptions)", () => {
  it("includes only the requested formats", () => {
    const g = compactFormatGuidance(["image", "carousel"]);
    expect(g).toContain(FORMAT_RULES.image.label);
    expect(g).toContain(FORMAT_RULES.carousel.label);
    expect(g).not.toContain(FORMAT_RULES.video.label);
  });

  it("defaults to all formats", () => {
    const g = compactFormatGuidance();
    for (const f of CREATIVE_FORMATS) expect(g).toContain(FORMAT_RULES[f].label);
  });
});
