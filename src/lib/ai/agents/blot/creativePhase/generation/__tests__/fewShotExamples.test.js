import { describe, it, expect } from "vitest";
import { HPPA_BODY_EXAMPLES, pickContrastingExample } from "../fewShotExamples";
import { renderFewShot } from "../buildAdPrompt";
import { HPPA, AWARENESS_STAGES, frameworkForAwareness } from "../frameworks";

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

  /**
   * ⚠️ BAB USED TO BE THE STUB IN THIS ASSERTION, and it is not one any more. The
   * awareness ladder now routes solution_aware → BAB, product_aware → PROOF_REVERSAL and
   * most_aware → OFFER_URGENCY, so all three ship real slot lists and real examples.
   * AIDA is the remaining stub, which is what makes it the right subject here.
   */
  it("returns empty string for a framework that has no example set", () => {
    expect(renderFewShot({ id: "AIDA" }, "Pets & Animals")).toBe("");
    expect(renderFewShot({ id: "NOT_A_FRAMEWORK" }, "Pets & Animals")).toBe("");
    expect(renderFewShot(null, "Pets & Animals")).toBe("");
  });

  /**
   * ⚠️ THE ONE THAT WOULD HAVE CAUGHT SHIPPING THE LADDER HALF-BUILT. Routing an
   * awareness stage to a framework with no worked example swaps a framework that HAS one
   * for a framework that does not — measurably worse output, dressed as a feature. Every
   * framework the ladder can select must render an example.
   */
  it("gives every framework the awareness ladder can select its own worked example", () => {
    for (const stage of AWARENESS_STAGES) {
      const fw = frameworkForAwareness(stage);
      const out = renderFewShot(fw, "Pets & Animals");
      expect(out, `${stage} → ${fw.id}`).toContain(`Worked example (${fw.id}`);
      expect(out, `${stage} → ${fw.id}`).toContain("primary_text_breakdown:");
      // The contamination guard has to hold on the new sets too.
      expect(out, `${stage} → ${fw.id}`).not.toMatch(/pee pad|whisker|pet/i);
    }
  });

  it("names every slot of the framework it is illustrating", () => {
    // An example that skips a slot teaches the model to skip it too.
    for (const fw of [HPPA, frameworkForAwareness("solution_aware"), frameworkForAwareness("product_aware"), frameworkForAwareness("most_aware")]) {
      const out = renderFewShot(fw, "Pets & Animals");
      for (const slot of fw.slots) {
        expect(out, `${fw.id}.${slot.name}`).toContain(`slot: ${slot.name}`);
      }
    }
  });
});
