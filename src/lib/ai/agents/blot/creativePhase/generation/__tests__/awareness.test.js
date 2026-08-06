import { describe, it, expect } from "vitest";
import { AWARENESS_STAGES, AWARENESS_GUIDANCE, AWARENESS_CHROME } from "../frameworks";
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

  // The whole point: chrome must not be constant across stages, or every ad
  // ends up with the same banner + pills + button.
  it("prescribes less chrome the colder the reader", () => {
    expect(AWARENESS_CHROME.unaware).toMatch(/none/i);
    expect(AWARENESS_CHROME.problem_aware).toMatch(/little to none|native/i);
    expect(AWARENESS_CHROME.most_aware).toMatch(/heavy/i);
    expect(new Set(Object.values(AWARENESS_CHROME)).size).toBe(AWARENESS_STAGES.length);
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

  it("says nothing about awareness when the angle has none", () => {
    const out = buildArtDirectorPrompt({ angle: { label: "x" } });
    expect(out).not.toContain("Reader already knows");
  });
});
