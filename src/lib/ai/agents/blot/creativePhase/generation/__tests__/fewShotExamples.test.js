import { describe, it, expect } from "vitest";
import { HPPA_BODY_EXAMPLES, pickContrastingExample } from "../fewShotExamples";
import { renderFewShot } from "../buildAdPrompt";
import { HPPA } from "../frameworks";

describe("pickContrastingExample", () => {
  it("returns a non-colliding example for an unrelated industry", () => {
    const ex = pickContrastingExample(HPPA_BODY_EXAMPLES, "Pets & Animals");
    expect(ex).toBeTruthy();
    expect(ex.collidesWith.some((kw) => "pets & animals".includes(kw))).toBe(false);
  });

  it("avoids the example whose category matches the brand industry", () => {
    // A beverage brand must not get the water-bottle example.
    const ex = pickContrastingExample(HPPA_BODY_EXAMPLES, "Food & Beverage");
    expect(ex.category).not.toMatch(/bottle/i);
  });

  it("avoids the desk example for an office-furniture brand", () => {
    const ex = pickContrastingExample(HPPA_BODY_EXAMPLES, "Office Furniture");
    expect(ex.category).not.toMatch(/desk/i);
  });

  it("falls back to the first example when industry is missing", () => {
    expect(pickContrastingExample(HPPA_BODY_EXAMPLES, null)).toBe(HPPA_BODY_EXAMPLES[0]);
    expect(pickContrastingExample(HPPA_BODY_EXAMPLES, "")).toBe(HPPA_BODY_EXAMPLES[0]);
  });
});

describe("renderFewShot", () => {
  it("renders the contrasting example's category in the header for a pet brand", () => {
    const out = renderFewShot(HPPA, "Pets & Animals");
    expect(out).toContain("Worked example (HPPA");
    expect(out).not.toMatch(/pee pad|whisker|pet/i);
    expect(out).toContain("primary_text_breakdown:");
    expect(out).toContain("cta:");
  });

  it("returns empty string for frameworks without slots", () => {
    expect(renderFewShot({ id: "BAB" }, "Pets & Animals")).toBe("");
  });
});
