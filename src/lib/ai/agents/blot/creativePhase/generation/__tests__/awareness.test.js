import { describe, it, expect } from "vitest";
import { AWARENESS_STAGES, AWARENESS_GUIDANCE, AWARENESS_CHROME, OVERLAY_TREATMENTS } from "../frameworks";
import { buildArtDirectorPrompt } from "../buildArtDirectorPrompt";

describe("awareness stages", () => {
  it("covers all five Schwartz stages, in order", () => {
    expect(AWARENESS_STAGES).toEqual([
      "unaware", "problem_aware", "solution_aware", "product_aware", "most_aware",
    ]);
  });

  it("has guidance and a chrome level for every stage", () => {
    for (const s of AWARENESS_STAGES) {
      expect(AWARENESS_GUIDANCE[s]).toBeTruthy();
      expect(AWARENESS_CHROME[s]).toBeTruthy();
    }
  });

  // Each stage must want a DIFFERENT treatment, or every ad ends up with the
  // same banner + pills + button.
  it("gives every stage its own treatment guidance", () => {
    expect(new Set(Object.values(AWARENESS_CHROME)).size).toBe(AWARENESS_STAGES.length);
    expect(AWARENESS_CHROME.unaware).toMatch(/not look like a brand ad/i);
    expect(AWARENESS_CHROME.most_aware).toMatch(/button/i);
  });

  // Regression: "cold reader" used to bottom out at "no text at all", which
  // produced wordless images. Native means it looks person-made, not silent.
  it("never tells a stage to go wordless", () => {
    for (const s of AWARENESS_STAGES) {
      expect(AWARENESS_CHROME[s]).not.toMatch(/^none\b/i);
    }
    expect(AWARENESS_CHROME.unaware).toMatch(/still needs words/i);
  });

  it("offers a spread of text treatments, not just a banner", () => {
    expect(OVERLAY_TREATMENTS.length).toBeGreaterThanOrEqual(8);
    const joined = OVERLAY_TREATMENTS.join(" ").toLowerCase();
    for (const t of ["handwritten", "caption bar", "blunt stat", "split labels", "quote card", "solid banner"]) {
      expect(joined).toContain(t);
    }
  });
});

describe("art director sees awareness", () => {
  it("carries the stage and its guidance into the brief", () => {
    const out = buildArtDirectorPrompt({ angle: { label: "x", awareness: "problem_aware" } });
    expect(out).toContain("problem_aware");
    expect(out).toContain(AWARENESS_GUIDANCE.problem_aware);
  });

  // Older locked plans wrote awareness_level before the field was renamed.
  it("still reads the legacy awareness_level key", () => {
    const out = buildArtDirectorPrompt({ angle: { label: "x", awareness_level: "most_aware" } });
    expect(out).toContain("most_aware");
  });

  it("offers the treatment menu whenever the ad carries text", () => {
    const out = buildArtDirectorPrompt({ angle: { label: "x" }, headline: "STOPS LEAKS" });
    expect(out).toContain("[PICK A TEXT TREATMENT]");
    expect(out).toMatch(/VARY IT ACROSS THE SET/);
  });

  it("says nothing about awareness when the angle has none", () => {
    const out = buildArtDirectorPrompt({ angle: { label: "x" } });
    expect(out).not.toContain("Reader already knows");
  });
});
