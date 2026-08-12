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
    const text = renderFormatMenu(formatEligibility({ surface: "build" }));
    expect(text).toMatch(/ask first/i);
    expect(text.toLowerCase()).toMatch(/clip/);
    expect(text).toMatch(/never promise a format or asset path you can't fulfill/i);
  });

  it("routes a video through build_campaign, NOT the standalone reel tool", () => {
    const text = renderFormatMenu(formatEligibility({ surface: "build" }));
    expect(text).toMatch(/call build_campaign/i);
    expect(text).toMatch(/do NOT use generate_reel/i);
  });

  it("never promises to assemble the user's own images into a carousel at build", () => {
    // At build the cards are GENERATED from the product seed, so the menu must
    // never imply the user's uploads get assembled into one.
    const text = renderFormatMenu(formatEligibility({ surface: "build", assetCount: 3 }));
    expect(text).toMatch(/GENERATE the cards/i);
    expect(text).toMatch(/don't promise to assemble the user's own images/i);
  });

  it("still refuses to promise a carousel on a surface that can't build one", () => {
    // Analysis/editor assemble from EXISTING assets, so one asset isn't enough.
    const text = renderFormatMenu(formatEligibility({ surface: "analysis", assetCount: 1 }));
    expect(text).toMatch(/CANNOT auto-generate a carousel here yet/i);
    expect(text).toMatch(/Do NOT promise to assemble their images/i);
  });

  /**
   * ⚠️ The menu is the OPTIONS; [FORMAT HISTORY] is what has already been tried.
   * A prompt block nothing points at goes unread, and that is how every campaign
   * ended up static — Blot could see its options but not that it had already spent
   * three ads on one of them.
   */
  it("points at the format history so the block is actually read", () => {
    const text = renderFormatMenu(formatEligibility({ surface: "build" }));
    expect(text).toMatch(/\[FORMAT HISTORY\]/);
    expect(text).toMatch(/before you choose/i);
  });

  it("tells Blot to recommend and let the user pick when they haven't said", () => {
    const text = renderFormatMenu(formatEligibility({ surface: "build" }));
    expect(text).toMatch(/HASN'T SAID WHICH FORMAT/i);
    expect(text).toMatch(/recommend one/i);
    expect(text).toMatch(/let them pick/i);
  });

  it("allows a MIX rather than rationing the test to one format", () => {
    const text = renderFormatMenu(formatEligibility({ surface: "build" }));
    expect(text).toMatch(/mixing formats/i);
  });

  // Repeating a format can be the right call when it is winning. The history is a
  // fact to reason from, not an instruction to rotate formats for its own sake.
  it("does not order Blot to switch formats just because one was used before", () => {
    const text = renderFormatMenu(formatEligibility({ surface: "build" })).toLowerCase();
    expect(text).not.toMatch(/always try a new format|never repeat|must switch|rotate formats/);
    expect(text).toMatch(/is a real choice when it is working/);
  });
});

describe("formatSelectionPlaybook — formatEligibility (the honesty gate)", () => {
  it("image is always buildable", () => {
    expect(formatEligibility({ surface: "build" }).image).toBe(true);
    expect(formatEligibility({ surface: "analysis", assetCount: 0 }).image).toBe(true);
  });

  it("video is buildable on every surface — AI motion animates the ad image", () => {
    // A user clip is an upgrade, not a prerequisite: the build generates the ad
    // image and animates it, so there is no surface where video is impossible.
    expect(formatEligibility({ surface: "build" }).video).toBe(true);
    expect(formatEligibility({ surface: "analysis" }).video).toBe(true);
    expect(formatEligibility({ surface: "editor" }).video).toBe(true);
    expect(formatEligibility({ surface: "build" }).reasons.video).toBeUndefined();
  });

  it("carousel at BUILD ignores asset count — the cards are generated", () => {
    // The dogfood bug this pins: assetCount=0 wrongly blocked a carousel whose
    // cards come from the product seed, not from anything the user uploaded.
    expect(formatEligibility({ surface: "build", assetCount: 0 }).carousel).toBe(true);
    expect(formatEligibility({ surface: "build", assetCount: 5 }).carousel).toBe(true);
    expect(formatEligibility({ surface: "build" }).carousel).toBe(true);
  });

  it("carousel on the analysis/editor surface just needs >=2 assets", () => {
    expect(formatEligibility({ surface: "analysis", assetCount: 1 }).carousel).toBe(false);
    expect(formatEligibility({ surface: "analysis", assetCount: 2 }).carousel).toBe(true);
    expect(formatEligibility({ surface: "editor", assetCount: 3 }).carousel).toBe(true);
  });
});

describe("formatSelectionPlaybook — clampFormatToEligible (guardrail)", () => {
  const buildEligibility = formatEligibility({ surface: "build", assetCount: 4 });

  it("keeps a chosen format that's buildable", () => {
    const out = clampFormatToEligible("image", buildEligibility);
    expect(out).toMatchObject({ format: "image", buildable: true, recommended: "image", surface_note: null });
  });

  it("every format survives the clamp at build — the build can make all three", () => {
    for (const f of ["image", "video", "carousel"]) {
      expect(clampFormatToEligible(f, buildEligibility)).toMatchObject({ format: f, buildable: true });
    }
  });

  it("falls back but PRESERVES the choice + a surface note when not buildable", () => {
    // Carousel on the editor surface assembles EXISTING assets, so one isn't enough.
    const thin = formatEligibility({ surface: "editor", assetCount: 1 });
    const out = clampFormatToEligible("carousel", thin);
    expect(out.buildable).toBe(false);
    expect(out.recommended).toBe("carousel");
    expect(out.format).toBe("image");
    expect(out.surface_note).toMatch(/2 assets/i);
  });

  it("defaults an unknown choice to image", () => {
    const out = clampFormatToEligible("hologram", buildEligibility);
    expect(out.format).toBe("image");
    expect(out.buildable).toBe(true);
  });
});

describe("formatSelectionPlaybook — renderers", () => {
  it("renderFormatMenu lists every format with its buildable-or-not line", () => {
    const e = formatEligibility({ surface: "build", assetCount: 0 });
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
