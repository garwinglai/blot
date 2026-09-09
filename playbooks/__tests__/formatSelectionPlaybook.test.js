import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

/**
 * ⚠️ THE MODULE READS ITS KILL SWITCHES AT LOAD, so every test here loads a fresh
 * copy with the env it wants. Two states matter and BOTH are covered: production,
 * where carousel and video are off and there is no format decision at all, and the
 * multi-format state we get back the moment either switch flips.
 *
 * The tests used to import the module once at the top, which meant they only ever
 * described the state the developer's shell happened to be in.
 */
async function loadWith(env = {}) {
  vi.resetModules();
  for (const [k, v] of Object.entries(env)) process.env[k] = v;
  return import("../formatSelectionPlaybook");
}

const ORIGINAL = { ...process.env };
beforeEach(() => {
  delete process.env.CAROUSEL_ADS_ENABLED;
  delete process.env.VIDEO_ADS_ENABLED;
});
afterEach(() => {
  process.env = { ...ORIGINAL };
});

// ── Production: one format, so there is nothing to choose ────────────────────

describe("formatSelectionPlaybook — production (video + carousel both off)", () => {
  it("says there is no format decision, and offers no menu", async () => {
    const { renderFormatMenu, formatEligibility } = await loadWith();
    const text = renderFormatMenu(formatEligibility({ surface: "build" }));
    expect(text).toMatch(/every ad is a single image/i);
    expect(text).toMatch(/no format decision/i);
  });

  it("never names a format the drafting step cannot produce", async () => {
    // ⚠️ THE FAILURE THIS PINS. Live 2026-09-09 the menu offered a carousel, Blot
    // recommended one for an angle, the owner agreed without registering it, and
    // propose_ad_scenes — which has no carousel path at all — failed to draft its
    // shot twice and stalled the campaign with nothing built.
    const { renderFormatMenu, formatEligibility } = await loadWith();
    const text = renderFormatMenu(formatEligibility({ surface: "build" }));
    expect(text).not.toMatch(/- Carousel:/);
    expect(text).not.toMatch(/- Video:/);
    expect(text).not.toMatch(/recommend one/i);
    expect(text).not.toMatch(/let them pick/i);
  });

  it("reports carousel as ineligible on every surface, with a reason", async () => {
    const { formatEligibility } = await loadWith();
    for (const surface of ["build", "analysis", "editor"]) {
      const e = formatEligibility({ surface, assetCount: 5 });
      expect(e.carousel, surface).toBe(false);
      expect(e.reasons.carousel, surface).toMatch(/turned off/i);
    }
  });

  it("image stays buildable everywhere — there is always an ad to make", async () => {
    const { formatEligibility } = await loadWith();
    expect(formatEligibility({ surface: "build" }).image).toBe(true);
    expect(formatEligibility({ surface: "analysis", assetCount: 0 }).image).toBe(true);
  });
});

// ── Carousel switched back on ────────────────────────────────────────────────

describe("formatSelectionPlaybook — no prescriptive guidance (LLM decides)", () => {
  const on = () => loadWith({ CAROUSEL_ADS_ENABLED: "true" });

  it("the menu carries labels + buildability only, no winsWhen/avoidWhen opinions", async () => {
    const { CREATIVE_FORMATS, FORMAT_MENU } = await on();
    for (const f of CREATIVE_FORMATS) {
      expect(FORMAT_MENU[f]).toHaveProperty("label");
      expect(FORMAT_MENU[f]).toHaveProperty("requires");
      // Deliberately no "when it wins" fields — that judgment is the LLM's.
      expect(FORMAT_MENU[f]).not.toHaveProperty("winsWhen");
      expect(FORMAT_MENU[f]).not.toHaveProperty("avoidWhen");
    }
  });

  it("the render never asserts which format is 'good for' a message", async () => {
    const { renderFormatMenu, formatEligibility } = await on();
    const text = renderFormatMenu(formatEligibility({ surface: "analysis", assetCount: 2 })).toLowerCase();
    expect(text).not.toMatch(/best for|good for|use .* when|wins when/);
    expect(text).toMatch(/you choose|your own judgment/);
  });

  it("tells Blot to ASK for the user's own asset before generating (any format)", async () => {
    const { renderFormatMenu, formatEligibility } = await on();
    const text = renderFormatMenu(formatEligibility({ surface: "build" }));
    expect(text).toMatch(/ask first/i);
    expect(text.toLowerCase()).toMatch(/clip/);
    expect(text).toMatch(/never promise a format or asset path you can't fulfill/i);
  });

  it("routes a video through build_campaign, NOT the standalone reel tool", async () => {
    const { renderFormatMenu, formatEligibility } = await on();
    const text = renderFormatMenu(formatEligibility({ surface: "build" }));
    expect(text).toMatch(/call build_campaign/i);
    expect(text).toMatch(/do NOT use generate_reel/i);
  });

  it("never promises to assemble the user's own images into a carousel at build", async () => {
    // At build the cards are GENERATED from the product seed, so the menu must
    // never imply the user's uploads get assembled into one.
    const { renderFormatMenu, formatEligibility } = await on();
    const text = renderFormatMenu(formatEligibility({ surface: "build", assetCount: 3 }));
    expect(text).toMatch(/GENERATE the cards/i);
    expect(text).toMatch(/don't promise to assemble the user's own images/i);
  });

  it("still refuses to promise a carousel on a surface that can't build one", async () => {
    // Analysis/editor assemble from EXISTING assets, so one asset isn't enough.
    const { renderFormatMenu, formatEligibility } = await on();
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
  it("points at the format history so the block is actually read", async () => {
    const { renderFormatMenu, formatEligibility } = await on();
    const text = renderFormatMenu(formatEligibility({ surface: "build" }));
    expect(text).toMatch(/\[FORMAT HISTORY\]/);
    expect(text).toMatch(/before you choose/i);
  });

  it("tells Blot to recommend and let the user pick when they haven't said", async () => {
    const { renderFormatMenu, formatEligibility } = await on();
    const text = renderFormatMenu(formatEligibility({ surface: "build" }));
    expect(text).toMatch(/HASN'T SAID WHICH FORMAT/i);
    expect(text).toMatch(/recommend one/i);
    expect(text).toMatch(/let them pick/i);
  });

  it("allows a MIX rather than rationing the test to one format", async () => {
    const { renderFormatMenu, formatEligibility } = await on();
    expect(renderFormatMenu(formatEligibility({ surface: "build" }))).toMatch(/mixing formats/i);
  });

  // Repeating a format can be the right call when it is winning. The history is a
  // fact to reason from, not an instruction to rotate formats for its own sake.
  it("does not order Blot to switch formats just because one was used before", async () => {
    const { renderFormatMenu, formatEligibility } = await on();
    const text = renderFormatMenu(formatEligibility({ surface: "build" })).toLowerCase();
    expect(text).not.toMatch(/always try a new format|never repeat|must switch|rotate formats/);
    expect(text).toMatch(/is a real choice when it is working/);
  });
});

describe("formatSelectionPlaybook — formatEligibility (the honesty gate)", () => {
  const on = () => loadWith({ CAROUSEL_ADS_ENABLED: "true" });

  it("image is always buildable", async () => {
    const { formatEligibility } = await on();
    expect(formatEligibility({ surface: "build" }).image).toBe(true);
    expect(formatEligibility({ surface: "analysis", assetCount: 0 }).image).toBe(true);
  });

  it("video is buildable on every surface — AI motion animates the ad image", async () => {
    // A user clip is an upgrade, not a prerequisite: the build generates the ad
    // image and animates it, so there is no surface where video is impossible.
    const { formatEligibility } = await on();
    expect(formatEligibility({ surface: "build" }).video).toBe(true);
    expect(formatEligibility({ surface: "analysis" }).video).toBe(true);
    expect(formatEligibility({ surface: "editor" }).video).toBe(true);
    expect(formatEligibility({ surface: "build" }).reasons.video).toBeUndefined();
  });

  it("carousel at BUILD ignores asset count — the cards are generated", async () => {
    // The dogfood bug this pins: assetCount=0 wrongly blocked a carousel whose
    // cards come from the product seed, not from anything the user uploaded.
    const { formatEligibility } = await on();
    expect(formatEligibility({ surface: "build", assetCount: 0 }).carousel).toBe(true);
    expect(formatEligibility({ surface: "build", assetCount: 5 }).carousel).toBe(true);
    expect(formatEligibility({ surface: "build" }).carousel).toBe(true);
  });

  it("carousel on the analysis/editor surface just needs >=2 assets", async () => {
    const { formatEligibility } = await on();
    expect(formatEligibility({ surface: "analysis", assetCount: 1 }).carousel).toBe(false);
    expect(formatEligibility({ surface: "analysis", assetCount: 2 }).carousel).toBe(true);
    expect(formatEligibility({ surface: "editor", assetCount: 3 }).carousel).toBe(true);
  });
});

describe("formatSelectionPlaybook — clampFormatToEligible (guardrail)", () => {
  const on = () => loadWith({ CAROUSEL_ADS_ENABLED: "true" });

  it("keeps a chosen format that's buildable", async () => {
    const { clampFormatToEligible, formatEligibility } = await on();
    const e = formatEligibility({ surface: "build", assetCount: 4 });
    expect(clampFormatToEligible("image", e))
      .toMatchObject({ format: "image", buildable: true, recommended: "image", surface_note: null });
  });

  it("every format survives the clamp at build — the build can make all three", async () => {
    const { clampFormatToEligible, formatEligibility } = await on();
    const e = formatEligibility({ surface: "build", assetCount: 4 });
    for (const f of ["image", "video", "carousel"]) {
      expect(clampFormatToEligible(f, e)).toMatchObject({ format: f, buildable: true });
    }
  });

  it("falls back but PRESERVES the choice + a surface note when not buildable", async () => {
    // Carousel on the editor surface assembles EXISTING assets, so one isn't enough.
    const { clampFormatToEligible, formatEligibility } = await on();
    const thin = formatEligibility({ surface: "editor", assetCount: 1 });
    const out = clampFormatToEligible("carousel", thin);
    expect(out.buildable).toBe(false);
    expect(out.recommended).toBe("carousel");
    expect(out.format).toBe("image");
    expect(out.surface_note).toMatch(/2 assets/i);
  });

  it("clamps a carousel to an image when the switch is OFF, keeping the choice visible", async () => {
    const { clampFormatToEligible, formatEligibility } = await loadWith();
    const out = clampFormatToEligible("carousel", formatEligibility({ surface: "build" }));
    expect(out.format).toBe("image");
    expect(out.buildable).toBe(false);
    expect(out.recommended).toBe("carousel");
  });

  it("defaults an unknown choice to image", async () => {
    const { clampFormatToEligible, formatEligibility } = await on();
    const out = clampFormatToEligible("hologram", formatEligibility({ surface: "build", assetCount: 4 }));
    expect(out.format).toBe("image");
    expect(out.buildable).toBe(true);
  });
});

describe("formatSelectionPlaybook — renderers", () => {
  it("renderFormatMenu lists every available format with its buildable-or-not line", async () => {
    const { renderFormatMenu, formatEligibility } = await loadWith({ CAROUSEL_ADS_ENABLED: "true" });
    const text = renderFormatMenu(formatEligibility({ surface: "build", assetCount: 0 }));
    expect(text).toMatch(/- Single image:/);
    expect(text).toMatch(/- Video:/);
    expect(text).toMatch(/- Carousel:/);
  });

  it("renderFormatMenu without eligibility just lists the menu", async () => {
    const { renderFormatMenu } = await loadWith({ CAROUSEL_ADS_ENABLED: "true" });
    const text = renderFormatMenu();
    expect(text).toContain("Single image");
    expect(text).not.toMatch(/BUILD right now/i);
  });

  it("compactFormatMenu returns labels only for the requested formats", async () => {
    const { compactFormatMenu, FORMAT_MENU } = await loadWith();
    const g = compactFormatMenu(["image", "carousel"]);
    expect(g).toContain(FORMAT_MENU.image.label);
    expect(g).toContain(FORMAT_MENU.carousel.label);
    expect(g).not.toContain(FORMAT_MENU.video.label);
  });
});
